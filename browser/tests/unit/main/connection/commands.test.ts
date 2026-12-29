/**
 * Unit tests for CommandRunner (src/main/connection/commands.ts) and the tab commands: results sent once, the
 * dialog race answered first and the late answer dropped, tab management,
 * recording and workflow playback.
 */
import { describe, it, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { capturePage, ViewportMismatchError } from '../../../../src/main/native/index.ts';
import { NATIVE_CAPTURE_TIMEOUT_MS, NATIVE_CAPTURE_TIMEOUT_MESSAGE } from '../../../../src/main/native/constants.ts';
import { ServerMessages } from '../../../../src/main/connection/server-messages.ts';
import { CommandRunner } from '../../../../src/main/connection/commands.ts';
import { resultSummary } from '../../../../src/main/connection/result-summary.ts';
import { TabManager } from '../../../../src/main/tabs/tabs.ts';
import { mainCtx } from '../../support/main-ctx.cjs';
import { FakeWebContents, flush } from '../../support/fakes.cjs';

describe('CommandRunner', () => {
  let ctx: any;
  beforeEach(() => {
    mock.timers.enable({ apis: ['setTimeout'] });
    ctx = mainCtx({ tabs: TabManager, commands: CommandRunner });
    ctx.actions = {
      runPageAction: async (id) => ctx.commands.sendResult(id, true, { url: 'u' }),
      waitForTabReady: async () => {},
    };
  });
  afterEach(() => mock.timers.reset());

  it('refuses local handoff even for the matching cloud tab', async () => {
    ctx.relay = { ownsReplayTab: () => true };
    ctx.agentTab.acceptReplay = () => true;
    const params = { tab_id: 1, url_hash: 'hash' };
    const local = await ctx.commands.runLocal('local', 'lane', 'claim_replay_tab', params);
    assert.deepEqual(local.data, { claimed: false });
    await ctx.commands.handleCommand({ id: 'remote', action: 'claim_replay_tab', lane: 'lane', params });
    assert.deepEqual(resultOf('remote')[0].data, { claimed: true });
  });

  /** The cmd_result for command `id`. */
  const resultOf = (id) => ctx.socket.ofType('cmd_result').filter((m) => m.id === id);

  it('only carries a typed native viewport refusal to a local caller', async () => {
    ctx.tabs.createTab('https://a.test/');
    const message = 'The viewport does not fit';
    ctx.actions.runPageAction = async () => {
      throw new ViewportMismatchError(message);
    };
    const local = await ctx.commands.runLocal('local', 'lane', 'screenshot');
    assert.equal(local.captureReason, 'viewport_mismatch');
    assert.equal(local.error, message);
    await ctx.commands.handleCommand({ id: 'remote', action: 'screenshot' });
    assert.deepEqual(resultOf('remote'), [{ type: 'cmd_result', id: 'remote', ok: false, data: null, error: message }]);
    ctx.actions.runPageAction = async () => {
      throw Object.assign(Error(message), { code: 'viewport_mismatch' });
    };
    const spoof = await ctx.commands.runLocal('other', 'lane', 'screenshot');
    assert.equal(spoof.captureReason, undefined);
  });

  it('marks a native capture deadline locally and ignores a matching error message or code', async () => {
    ctx.tabs.createTab('https://a.test/');
    const view = ctx.tabs.getActiveView();
    view.webContents.capturePage = () => new Promise(() => {});
    ctx.actions.runPageAction = () => capturePage(view);
    const pending = ctx.commands.runLocal('slow', 'lane', 'screenshot');
    await flush();
    mock.timers.tick(NATIVE_CAPTURE_TIMEOUT_MS);
    const result = await pending;
    assert.equal(result.captureReason, 'capture_timeout');
    assert.equal(result.error, NATIVE_CAPTURE_TIMEOUT_MESSAGE);
    view.webContents.capturePage = async () => {
      throw Object.assign(Error(NATIVE_CAPTURE_TIMEOUT_MESSAGE), {
        reason: 'capture_timeout',
        code: 'capture_timeout',
      });
    };
    assert.equal((await ctx.commands.runLocal('fake', 'lane', 'screenshot')).captureReason, undefined);
  });

  it('keeps destroyed target reports local to screenshots', async (t) => {
    const view = { webContents: { isDestroyed: () => true } };
    t.mock.method(ctx.agentTab, 'drive', () => view);
    const failure = { ok: false, data: null, error: 'No active tab' };
    const shot = await ctx.commands.runLocal('local', 'lane', 'screenshot');
    assert.deepEqual(shot, { ...failure, captureReason: 'tab_unavailable' });
    assert.deepEqual(await ctx.commands.runLocal('other', 'lane', 'click'), failure);
    await ctx.commands.handleCommand({ id: 'remote', action: 'screenshot' });
    assert.deepEqual(resultOf('remote'), [{ type: 'cmd_result', id: 'remote', ...failure }]);
  });

  it('marks a read with no tab of its own, or outside browsing mode, locally only', async () => {
    for (const action of ['read_console', 'read_network']) {
      const noTab = { ok: false, data: null, error: 'No tab of your own to read. Open one with open_tab first.' };
      assert.deepEqual(await ctx.commands.runLocal('local', 'lane', action), {
        ...noTab,
        tabReason: 'tab_unavailable',
      });
      await ctx.commands.handleCommand({ id: action, action });
      assert.deepEqual(resultOf(action), [{ type: 'cmd_result', id: action, ...noTab }]);
      ctx.shell.browsingMode = false;
      const notReady = { ok: false, data: null, error: 'Browser not ready' };
      assert.deepEqual(await ctx.commands.runLocal('local', 'lane', action), {
        ...notReady,
        tabReason: 'browser_not_ready',
      });
      ctx.shell.browsingMode = true;
    }
  });

  it('keeps a failed load code on the local path only', async () => {
    ctx.tabs.createTab('https://a.test/');
    ctx.actions.runPageAction = async (id) => ctx.commands.sendResult(id, false, null, 'private', 'load_failed');
    assert.equal((await ctx.commands.runLocal('local-load', 'lane', 'navigate')).loadReason, 'load_failed');
    await ctx.commands.handleCommand({ id: 'remote-load', action: 'navigate' });
    assert.deepEqual(resultOf('remote-load'), [
      { type: 'cmd_result', id: 'remote-load', ok: false, data: null, error: 'private' },
    ]);
  });

  it('keeps the completed wait code on the local path only', async () => {
    ctx.tabs.createTab('https://a.test/');
    ctx.actions.runPageAction = async (id) => ctx.commands.sendResult(id, false, null, 'private', 'wait_expired');
    const result = await ctx.commands.runLocal('local', 'lane', 'wait');
    assert.equal(result.waitReason, 'wait_expired');
    await ctx.commands.handleCommand({ id: 'remote', action: 'wait' });
    assert.deepEqual(resultOf('remote'), [
      { type: 'cmd_result', id: 'remote', ok: false, data: null, error: 'private' },
    ]);
  });

  it('runs a page command only once the tab’s translation has been undone', async () => {
    ctx.tabs.createTab('https://a.test/');
    let restore!: () => void;
    const order: string[] = [];
    ctx.translation = {
      released: () => new Promise<void>((resolve) => (restore = () => (order.push('restored'), resolve()))),
    };
    ctx.actions.runPageAction = async (id) => (order.push('ran'), ctx.commands.sendResult(id, true, {}));
    const running = ctx.commands.handleCommand({ id: 't1', action: 'click' });
    await flush();
    assert.deepEqual(order, []);
    restore();
    await running;
    assert.deepEqual(order, ['restored', 'ran']);
  });

  it('says the browser is not ready outside browsing mode', async () => {
    ctx.shell.browsingMode = false;
    await ctx.commands.handleCommand({ id: 'c1', action: 'click' });
    assert.deepEqual(resultOf('c1'), [
      { type: 'cmd_result', id: 'c1', ok: false, data: null, error: 'Browser not ready' },
    ]);
  });

  it('only marks unavailable tab lists and opens locally, with no new socket fields', async () => {
    ctx.shell.browsingMode = false;
    const failure = { ok: false, data: null, error: 'Browser not ready' };
    for (const action of ['list_tabs', 'open_tab']) {
      const local = await ctx.commands.runLocal('local', 'lane', action);
      assert.deepEqual(local, { ...failure, tabReason: 'browser_not_ready' });
      await ctx.commands.handleCommand({ id: action, action });
      assert.deepEqual(resultOf(action), [{ type: 'cmd_result', id: action, ...failure }]);
    }
    assert.deepEqual(await ctx.commands.runLocal('other', 'lane', 'switch_tab'), failure);
  });

  it('needs an active tab for page actions', async () => {
    await ctx.commands.handleCommand({ id: 'c2', action: 'click' });
    assert.equal(resultOf('c2')[0].error, 'No active tab');
    ctx.tabs.createTab('https://a.test/');
    await ctx.commands.handleCommand({ id: 'c3', action: 'click' });
    assert.deepEqual(resultOf('c3')[0].data, { url: 'u' });
  });

  it('refuses an action that is not a string before any command map can read it as one', async () => {
    ctx.tabs.createTab('https://a.test/');
    let reached = false;
    ctx.actions.runPageAction = async () => (reached = true);
    for (const action of [['evaluate_raw'], ['open_tab'], { a: 1 }, 7]) {
      await ctx.commands.handleCommand({ id: 'n', action, params: { expression: '1' } });
    }
    assert.equal(reached, false);
    assert.equal(ctx.tabs.list.length, 1);
    assert.deepEqual(new Set(resultOf('n').map((m) => m.error)), new Set(['action must be a string']));
  });

  it('carries our tab_unprotected code to the server, and never an Electron or Node code', async () => {
    ctx.tabs.createTab('https://a.test/');
    const thrown = (code) => async () => {
      throw Object.assign(new Error('no'), { code });
    };
    ctx.actions.runPageAction = thrown('tab_unprotected');
    await ctx.commands.handleCommand({ id: 'u1', action: 'navigate' });
    ctx.actions.runPageAction = thrown('ERR_NAME_NOT_RESOLVED');
    await ctx.commands.handleCommand({ id: 'u2', action: 'navigate' });
    assert.equal(resultOf('u1')[0].code, 'tab_unprotected');
    assert.equal('code' in resultOf('u2')[0], false);
  });

  it('refuses open_tab on a tab that could not be protected, with its code', async () => {
    mock.method(console, 'error', () => {});
    mock.method(ctx.protection, 'resetTabCDP', () => {});
    ctx.protection.setupTabCDP = async () => false;
    await ctx.commands.handleCommand({ id: 'o1', action: 'open_tab', params: { url: 'https://b.test/' } });
    const [answer] = resultOf('o1');
    assert.deepEqual([answer.ok, answer.code], [false, 'tab_unprotected']);
    assert.match(answer.error, /could not be protected/);
    assert.equal('tabReason' in answer, false);
    const local = await ctx.commands.runLocal('local', 'lane', 'open_tab', { url: 'https://b.test/' });
    assert.deepEqual(local, { ok: false, data: null, error: answer.error, tabReason: 'tab_protection_failed' });
  });

  it('does not classify an unrelated readiness error by its message or code', async () => {
    ctx.actions.waitForTabReady = async () => {
      throw Object.assign(Error('Browser not ready'), { code: 'tab_unprotected' });
    };
    const local = await ctx.commands.runLocal('local', 'lane', 'open_tab');
    assert.deepEqual(local, { ok: false, data: null, error: 'Browser not ready' });
  });

  it('turns a thrown action into an error result', async () => {
    ctx.tabs.createTab('https://a.test/');
    ctx.actions.runPageAction = async () => {
      throw new Error('boom');
    };
    await ctx.commands.handleCommand({ id: 'c4', action: 'click' });
    assert.equal(resultOf('c4')[0].error, 'boom');
  });

  it('open_tab opens only http(s) and about:blank, and makes no tab for anything else', async () => {
    for (const url of ['file:///etc/passwd', 'javascript:alert(1)', 'view-source:https://x.test']) {
      await ctx.commands.handleCommand({ id: 'f', action: 'open_tab', params: { url } });
      const local = await ctx.commands.runLocal('local', 'lane', 'open_tab', { url });
      assert.equal(local.tabReason, 'address_rejected');
      assert.equal(local.error, resultOf('f')[0].error);
    }
    assert.ok(resultOf('f').every((result) => !('code' in result) && !('tabReason' in result)));
    assert.equal(ctx.tabs.list.length, 0);
    assert.deepEqual(
      new Set(resultOf('f').map((m) => m.error)),
      new Set(['Only http and https addresses, or about:blank, can be opened.']),
    );
  });

  it('open_tab with no address opens the start page, so a person never sees a bare about:blank', async () => {
    await ctx.commands.handleCommand({ id: 'h', action: 'open_tab' });
    assert.equal(ctx.tabs.list[0].home, true);
    assert.equal(resultOf('h')[0].ok, true);
  });

  it('answers a command from this machine to its caller, never to the server', async () => {
    const answer = await ctx.commands.runLocal('local-1', 'mcp-s1', 'open_tab', { url: 'https://a.test/' });
    assert.equal(answer.ok, true);
    assert.equal(answer.data.url, 'https://a.test/');
    assert.equal(resultOf('local-1').length, 0, 'nothing went to the server');
  });

  it('answers a local command even with no server connection', async () => {
    ctx.socket.open = false;
    const answer = await ctx.commands.runLocal('local-2', 'mcp-s1', 'list_tabs');
    assert.equal(answer.ok, true);
  });

  it('without server agents, an agent still never moves into the person’s background tabs', async () => {
    const mine = ctx.tabs.createTab('https://mine.test/', false);
    await ctx.commands.handleCommand({
      id: 'o',
      lane: 'mcp-a',
      action: 'open_tab',
      params: { url: 'https://a.test/' },
    });
    await ctx.commands.handleCommand({ id: 's', lane: 'mcp-a', action: 'switch_tab', params: { tab_id: mine } });
    assert.match(resultOf('s')[0].error, /belongs to the person/);
    await ctx.commands.handleCommand({ id: 'l', lane: 'mcp-a', action: 'list_tabs' });
    const yours = resultOf('l')[0]
      .data.tabs.filter((t) => t.yours)
      .map((t) => t.id);
    assert.equal(yours.includes(mine), false);
  });

  it('classifies only local switch failures without changing tab access, close replies or remote results', async () => {
    const personal = ctx.tabs.createTab('https://mine.test/', false);
    const local = (id, action, tab_id) => ctx.commands.runLocal(id, 'mcp-work', action, { tab_id });
    const opened = await ctx.commands.runLocal('open', 'mcp-work', 'open_tab', { url: 'https://a.test/' });
    const missing = await local('missing', 'switch_tab', 999);
    assert.equal(missing.tabReason, 'tab_not_found');
    assert.equal(missing.error, 'Tab 999 not found');
    const denied = await local('denied', 'switch_tab', personal);
    assert.equal(denied.tabReason, 'tab_access_refused');
    assert.match(denied.error, /belongs to the person/);
    const owned = await local('owned', 'switch_tab', opened.data.tab_id);
    assert.deepEqual(owned, { ok: true, data: { tab_id: opened.data.tab_id }, error: null });
    const closed = await local('close', 'close_tab', 999);
    assert.deepEqual(closed, { ok: false, data: null, error: missing.error });
    await ctx.commands.handleCommand({ id: 'server', action: 'switch_tab', params: { tab_id: 999 } });
    assert.deepEqual(resultOf('server'), [
      { type: 'cmd_result', id: 'server', ok: false, data: null, error: missing.error },
    ]);
  });

  it('never closes a tab the person opened', async () => {
    const mine = ctx.tabs.createTab('https://mine.test/', true);
    await ctx.commands.handleCommand({ id: 'x', action: 'close_tab', params: { tab_id: mine } });
    await ctx.commands.handleCommand({ id: 'y', action: 'close_tab' });
    for (const id of ['x', 'y']) assert.match(resultOf(id)[0].error, /only tabs it opened itself/);
    assert.deepEqual(
      ctx.tabs.list.map((t) => t.id),
      [mine],
    );
  });

  it('never closes a tab another agent opened, only its own', async () => {
    await ctx.commands.handleCommand({
      id: 'a',
      lane: 'agent-a',
      action: 'open_tab',
      params: { url: 'https://a.test/' },
    });
    const theirs = resultOf('a')[0].data.tab_id;
    await ctx.commands.handleCommand({ id: 'b', lane: 'agent-b', action: 'close_tab', params: { tab_id: theirs } });
    assert.match(resultOf('b')[0].error, /only tabs it opened itself/);
    await ctx.commands.handleCommand({ id: 'c', lane: 'agent-a', action: 'close_tab', params: { tab_id: theirs } });
    assert.equal(resultOf('c')[0].ok, true);
    assert.equal(ctx.tabs.find(theirs), undefined);
  });

  it('opens, lists, switches and closes tabs', async () => {
    await ctx.commands.handleCommand({ id: 'o', action: 'open_tab', params: { url: 'https://a.test/' } });
    await ctx.commands.handleCommand({ id: 'o2', action: 'open_tab' });
    await ctx.commands.handleCommand({ id: 's', action: 'switch_tab', params: { tab_id: 1 } });
    await ctx.commands.handleCommand({ id: 'bad', action: 'switch_tab', params: { tab_id: 9 } });
    await ctx.commands.handleCommand({ id: 'l', action: 'list_tabs' });
    await ctx.commands.handleCommand({ id: 'x', action: 'close_tab' });
    assert.deepEqual(resultOf('o')[0].data, { tab_id: 1, url: 'https://a.test/' });
    assert.deepEqual(resultOf('o2')[0].data, { tab_id: 2, url: 'about:blank' });
    assert.equal(resultOf('bad')[0].error, 'Tab 9 not found');
    assert.deepEqual(
      resultOf('l')[0].data.tabs.map((t) => t.active),
      [true, false],
    );
    assert.deepEqual(
      ctx.tabs.list.map((t) => t.id),
      [2],
    );
  });

  it("keeps the agent on its own tab while the person uses another, and never takes the person's", async () => {
    ctx.control.state = { mode: 'agent', mine: false, interactive: false, connected: true, localClients: 0 };
    ctx.tabs.createTab('https://agent.test/');
    ctx.tabs.createTab('https://person.test/');
    ctx.tabs.activateTab(1);
    const driven: unknown[] = [];
    ctx.actions.runPageAction = async (id, _action, _params, view) => {
      driven.push(view);
      ctx.commands.sendResult(id, true, {});
    };
    await ctx.commands.handleCommand({ id: 'c1', action: 'click' });
    ctx.tabs.activateTab(2); // the person turns to their own tab
    await ctx.commands.handleCommand({ id: 'c2', action: 'click' });
    await ctx.commands.handleCommand({ id: 'sw', action: 'switch_tab', params: { tab_id: 2 } });
    await ctx.commands.handleCommand({ id: 'op', action: 'open_tab', params: { url: 'https://more.test/' } });
    await ctx.commands.handleCommand({ id: 'l', action: 'list_tabs' });
    const agentView = ctx.tabs.find(1).view;
    assert.deepEqual(driven, [agentView, agentView]);
    assert.equal(resultOf('sw')[0].error, 'The person is using that tab. Use another tab, or open_tab.');
    assert.equal(ctx.tabs.activeTabId, 2, 'the agent opening a tab never pulls the person off theirs');
    assert.equal(ctx.agentTab.id, 3, 'the tab the agent opened is its tab');
    assert.deepEqual(
      resultOf('l')[0]
        .data.tabs.filter((t) => t.active)
        .map((t) => t.id),
      [3],
    );
  });

  it("answers a held dialog at once and drops the interrupted command's late answer", async () => {
    const page = new FakeWebContents();
    ctx.dialogs.watch(page);
    let finish;
    ctx.tabs.createTab('https://a.test/');
    ctx.actions.runPageAction = (id) => new Promise((r) => (finish = () => r(ctx.commands.sendResult(id, true, {}))));
    const running = ctx.commands.handleCommand({ id: 'd', action: 'click' });
    await flush();
    page.nativeDialog('confirm', 'Delete?');
    await running;
    assert.match(resultOf('d')[0].error, /A JavaScript confirm dialog is open: "Delete\?"/);
    finish();
    await flush();
    assert.equal(resultOf('d').length, 1);
    await ctx.dialogs.answer(true);
  });

  it('lets handle_dialog and dialog-safe commands run while a confirm dialog is already held', async () => {
    const page = new FakeWebContents();
    ctx.dialogs.watch(page);
    ctx.tabs.createTab('https://a.test/');
    page.nativeDialog('confirm', 'Proceed?');
    await ctx.commands.handleCommand({ id: 'blocked', action: 'click' });
    assert.match(resultOf('blocked')[0].error, /A JavaScript confirm dialog is open: "Proceed\?"/);
    await ctx.commands.handleCommand({ id: 'tabs', action: 'list_tabs' });
    assert.equal(resultOf('tabs')[0].ok, true);
    await ctx.commands.handleCommand({ id: 'ans', action: 'handle_dialog', params: { accept: true } });
    assert.deepEqual(resultOf('ans')[0].data, { type: 'confirm', message: 'Proceed?', accepted: true });
    assert.equal(ctx.dialogs.current(), null);
  });

  it('attaches a dialog that fired during a command to its result', async () => {
    const page = new FakeWebContents();
    ctx.dialogs.watch(page);
    ctx.tabs.createTab('https://a.test/');
    ctx.actions.runPageAction = async (id) => {
      page.nativeDialog('alert', 'Saved');
      ctx.commands.sendResult(id, true, null);
    };
    await ctx.commands.handleCommand({ id: 'a', action: 'click' });
    assert.match(resultOf('a')[0].data.dialog, /Dialog \(alert\): "Saved"/);
  });

  it('sends nothing while the socket is down', () => {
    ctx.socket.open = false;
    ctx.commands.sendResult('z', true, {});
    assert.equal(ctx.socket.sent.length, 0);
  });

  it('runs recording commands through the recording queue', async () => {
    ctx.recorder = { queueRecording: (work) => work(), remote: async (mode) => ({ recording: mode === 'start' }) };
    await ctx.commands.handleCommand({ id: 'r', action: 'record', params: { mode: 'start' } });
    assert.deepEqual(resultOf('r')[0].data, { recording: true });
  });

  it('plays a workflow and reports its run', async () => {
    const workspace = {
      draft: {},
      run: { id: 'run', status: 'succeeded', assertions: 2 },
      persisted: 0,
      busy: () => false,
      persist() {
        this.persisted++;
      },
      async start(options) {
        this.options = options;
      },
    };
    ctx.workspace = workspace;
    ctx.recorder = {
      recording: false,
      adopt(steps) {
        this.steps = steps;
      },
    };
    await ctx.commands.handleCommand({
      id: 'w',
      action: 'workflow',
      params: { draft: { steps: [] }, variables: { a: 1 } },
    });
    assert.deepEqual(resultOf('w')[0].data, { id: 'run', status: 'succeeded', assertions: 2, error: undefined });
    assert.deepEqual(workspace.options, { vars: { a: 1 }, autoHeal: true });
    assert.equal(workspace.persisted, 2);
  });

  it('routes a remote stop to the matching workflow even during startup and ignores stale stops', async () => {
    const start = Promise.withResolvers<void>();
    const controls: string[] = [];
    let busy = false;
    const workspace = {
      run: { id: 'first', status: 'starting' },
      busy: () => busy,
      persist() {},
      start() {
        busy = true;
        return start.promise;
      },
      control(command) {
        controls.push(command);
        busy = false;
        this.run.status = 'stopped';
      },
    };
    ctx.workspace = workspace;
    ctx.recorder = { recording: false, adopt() {} };
    const messages = new ServerMessages(ctx);
    const stop = (id) => messages.handle({ type: 'workflow_stop', id });
    const draft = { steps: [{ action: 'pause', ms: 500 }] };
    const running = ctx.commands.handleCommand({ id: 'original', action: 'workflow', params: { draft } });
    await flush();
    await stop('other');
    assert.deepEqual(controls, []);
    await stop('original');
    start.resolve();
    await running;
    assert.equal(resultOf('original')[0].data.status, 'stopped');
    workspace.run = { id: 'later', status: 'running' };
    busy = true;
    await stop('original');
    assert.deepEqual(controls, ['stop']);
  });

  it('refuses a workflow while recording', async () => {
    ctx.workspace = { busy: () => false };
    ctx.recorder = { recording: true };
    await ctx.commands.handleCommand({ id: 'w2', action: 'workflow', params: {} });
    assert.match(resultOf('w2')[0].error, /Finish the active recording/);
  });
});

describe('resultSummary', () => {
  it('shows the shape of a result, not its payload', () => {
    const summary = resultSummary('abcdefghijkl', true, {
      screenshot: 'x'.repeat(2048),
      format: 'toon',
      page: 'm'.repeat(600),
      blocks: [1, 2, 3],
      elements: [1, 2],
      tabs: [1],
    });
    assert.deepEqual(summary, {
      id: 'abcdefgh',
      ok: true,
      screenshot: '2KB',
      format: 'toon',
      page: 'm'.repeat(500) + '...',
      blocks: '3 blocks',
      elements: '2 elements',
      tabs: '1 tabs',
    });
    assert.deepEqual(resultSummary('id', false, null, 'bad'), { id: 'id', ok: false, error: 'bad' });
  });
});
