/**
 * The MCP port over real HTTP on this machine: only an agent with the token gets
 * in, a web page or another host name never does, and each session drives the
 * browser as its own agent, paused like any other in Human Mode.
 */
import { describe, it, before, after, mock, type TestContext } from 'node:test';
import { PasswordLockError } from '../../../../src/main/control/control-state.ts';
import { PASSWORD_LOCK_MESSAGE } from '../../../../src/main/control/constants.ts';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';

process.env.OYA_MCP_PORT = String(40_000 + Math.floor(Math.random() * 20_000));
const PORT = Number(process.env.OYA_MCP_PORT);
const { LocalMcp } = await import('../../../../src/main/local-mcp/server.ts');

/** A keychain that seals reversibly. */
const keychain = {
  isEncryptionAvailable: () => true,
  getSelectedStorageBackend: () => 'keychain',
  encryptString: (text: string) => Buffer.from(text),
  decryptString: (data: Buffer) => data.toString(),
};

describe('LocalMcp', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oya-mcp-'));
  const ran: unknown[][] = [];
  let paused = false;
  let locked = false;
  const deps: any = {
    electron: { app: { getPath: () => dir }, safeStorage: keychain },
    control: {
      beginLocalCommand: async () => {
        if (locked) throw new PasswordLockError();
        if (paused) throw new Error('Automation paused for human control');
        return () => {};
      },
    },
    commands: {
      runLocal: async (...args: unknown[]) => (ran.push(args), { ok: true, data: { page: 'p' }, error: null }),
    },
  };
  let verified = false;
  const mcp = new LocalMcp(deps, async () => verified);
  before(() => mcp.start());
  after(() => (mcp.stop(), fs.rmSync(dir, { recursive: true, force: true })));

  /** Posts `body` to the port with `headers` (the token unless told otherwise). */
  const post = (body: object, headers: Record<string, string> = {}) =>
    fetch(`http://127.0.0.1:${PORT}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${mcp.token}`, ...headers },
      body: JSON.stringify(body),
    });
  const init = { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} };

  it('keeps its token across restarts, sealed in the app data folder', () => {
    assert.match(mcp.token, /^oya_local_/);
    assert.equal(new LocalMcp(deps)['secret'], '');
    assert.ok(fs.existsSync(path.join(dir, 'local-mcp-token.enc')));
  });

  it('reports only an accepted initialization, without waiting for its report', async () => {
    let calls = 0;
    deps.localReporting = {
      connected: () => {
        calls++;
        return new Promise(() => {});
      },
    };
    try {
      await post(init, { Authorization: 'Bearer wrong' });
      await post({ ...init, jsonrpc: 'bad' });
      await post({ ...init, id: undefined });
      await post({ ...init, method: 'tools/list' });
      assert.equal(calls, 0);
      assert.equal((await post(init)).status, 200);
      assert.equal(calls, 1);
    } finally {
      delete deps.localReporting;
    }
  });

  it('records authorized tool success, unknown tools and human refusals once each', async () => {
    const measurements: unknown[] = [];
    deps.localReporting = { activity: { begin: (_session, tool) => (result) => measurements.push([tool, result]) } };
    const call = { ...init, method: 'tools/call', params: { name: 'list_tabs' } };
    try {
      await post(call, { Authorization: 'invalid' });
      await post(call);
      await post({ ...call, params: { name: 'untrusted' } });
      paused = true;
      await post(call);
      assert.deepEqual(measurements, [
        ['list_tabs', 'ok'],
        ['unknown', 'refused'],
        ['list_tabs', 'refused'],
      ]);
    } finally {
      paused = false;
      delete deps.localReporting;
    }
  });

  it('refuses a request without the token', async () => {
    assert.equal((await post(init, { Authorization: 'Bearer nope' })).status, 401);
  });

  /** One agent and one socket exercise the same transport as the signed desktop daemon. */
  function signedCall(agent: http.Agent, method: string, nonce = ''): Promise<http.IncomingMessage> {
    const headers = { Authorization: 'OyaKeel', 'oya-keel-challenge': nonce };
    return new Promise((resolve, reject) => {
      const request = http.request(mcp.url, { agent, method, headers }, (response) => {
        response.on('end', () => resolve(response)).resume();
      });
      request.on('error', reject);
      request.end(method === 'POST' ? JSON.stringify(init) : undefined);
    });
  }

  it('requires independent signed process proof for the Keel scheme', async () => {
    const headers = { Authorization: 'OyaKeel' };
    assert.equal((await post(init, headers)).status, 401);
    verified = true;
    try {
      assert.equal((await post(init, { ...headers, Origin: 'null' })).status, 403);
      assert.equal((await post(init, { Authorization: 'Bearer OyaKeel' })).status, 401);
      assert.equal((await post(init, headers)).status, 401, 'a signed peer alone cannot authorize a queued request');
      const agent = new http.Agent({ keepAlive: true, maxSockets: 1 });
      try {
        const challenge = await signedCall(agent, 'HEAD');
        assert.equal(challenge.statusCode, 200);
        const nonce = String(challenge.headers['oya-keel-challenge']);
        assert.match(nonce, /^[a-f0-9]{64}$/);
        assert.equal((await signedCall(agent, 'POST', nonce)).statusCode, 200);
        assert.equal((await signedCall(agent, 'POST', nonce)).statusCode, 401);
      } finally {
        agent.destroy();
      }
    } finally {
      verified = false;
    }
  });

  it('refuses a web page, which always sends an Origin, even with the token', async () => {
    assert.equal((await post(init, { Origin: 'https://evil.test' })).status, 403);
  });

  it('refuses another host name, so a rebound DNS name cannot reach it', async () => {
    const status = await new Promise<number>((resolve) => {
      const req = http.request(
        {
          host: '127.0.0.1',
          port: PORT,
          path: '/mcp',
          method: 'POST',
          headers: { Host: 'evil.test', Authorization: `Bearer ${mcp.token}` },
        },
        (res) => (res.resume(), resolve(res.statusCode!)),
      );
      req.end('{}');
    });
    assert.equal(status, 403);
  });

  it('starts a session on initialize and runs each tool call as that session’s own agent', async () => {
    const opened = await post(init);
    const session = opened.headers.get('mcp-session-id')!;
    assert.equal(opened.status, 200);
    const call = { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'open_tab', arguments: {} } };
    const reply: any = await (await post(call, { 'Mcp-Session-Id': session })).json();
    assert.equal(reply.result.content[0].text, 'p');
    assert.equal(ran.at(-1)![1], `mcp-${session}`);
    assert.equal(ran.at(-1)![2], 'open_tab');
  });

  it('tells the agent to wait while the person holds the browser in Human Mode', async () => {
    paused = true;
    const call = { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'list_tabs', arguments: {} } };
    const reply: any = await (await post(call)).json();
    paused = false;
    assert.equal(reply.result.isError, true);
    assert.match(reply.result.content[0].text, /OyaAI Mode/);
  });

  it('says what clears a password lock instead of advising a mode switch, and counts it apart', async () => {
    const marks: unknown[][] = [];
    deps.localReporting = {
      activity: {
        begin:
          () =>
          (...args: unknown[]) =>
            marks.push(args),
      },
    };
    locked = true;
    const call = { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'list_tabs', arguments: {} } };
    const reply: any = await (await post(call)).json().finally(() => ((locked = false), delete deps.localReporting));
    assert.equal(reply.result.content[0].text, PASSWORD_LOCK_MESSAGE);
    assert.doesNotMatch(reply.result.content[0].text, /OyaAI Mode/);
    assert.deepEqual(marks, [['refused', 'password_lock']]);
  });

  it('never offers its token when another program holds the port', async () => {
    const second = new LocalMcp(deps);
    await second.start(); // the first one already holds the port
    assert.equal(second.token, '', 'agents must not be configured to send the token elsewhere');
    second.stop();
  });

  it('reports only fixed reasons and leaves the caller-visible diagnostic intact', async (t) => {
    const reasons: unknown[] = [];
    const activity = {
      begin:
        () =>
        (...args: unknown[]) =>
          reasons.push(args),
    };
    const prior = deps.localReporting;
    deps.localReporting = { activity };
    t.mock.method(deps.commands, 'runLocal', async (_id, _lane, action) =>
      action === 'browser_debug'
        ? { ok: true, data: { browserReply: { ok: false, text: 'private', data: { reason: 'private' } } } }
        : { ok: false, error: 'private', waitReason: 'wait_expired' },
    );
    try {
      for (const name of ['browser_eval', 'wait_for']) {
        const result = await (await post({ jsonrpc: '2.0', method: 'tools/call', id: 1, params: { name } })).json();
        assert.equal(result.result.content[0].text, 'private');
        assert.equal(result.result.isError, true);
      }
      assert.deepEqual(reasons, [
        ['error', 'browser_error'],
        ['error', 'wait_expired'],
      ]);
    } finally {
      deps.localReporting = prior;
    }
  });

  /** Observe actual command results at the authenticated port while keeping tab contents synthetic. */
  async function observedCommands(t: TestContext) {
    const { CommandRunner } = await import('../../../../src/main/connection/commands.ts');
    const { TabManager } = await import('../../../../src/main/tabs/tabs.ts');
    const { mainCtx } = await import('../../support/main-ctx.cjs');
    const ctx = mainCtx({ tabs: TabManager, commands: CommandRunner });
    t.mock.method(deps.commands, 'runLocal', ctx.commands.runLocal.bind(ctx.commands));
    const observations: unknown[] = [];
    const begin = (_session, tool) => (outcome, reason) => observations.push([tool, outcome, reason]);
    const prior = deps.localReporting;
    deps.localReporting = { activity: { begin } };
    t.after(() => {
      deps.localReporting = prior;
    });
    const call = async (name: string, args = {}) => {
      const params = { name, arguments: args };
      const response = await post({ ...init, method: 'tools/call', params });
      return (await response.json()).result;
    };
    return { ctx, call, observations };
  }

  it('reports repeated tab failures and an empty list once each without changing the MCP reply', async (t) => {
    const { ctx, call, observations } = await observedCommands(t);
    ctx.shell.browsingMode = false;
    for (const name of ['list_tabs', 'list_tabs', 'open_tab']) {
      assert.deepEqual(await call(name), { isError: true, content: [{ type: 'text', text: 'Browser not ready' }] });
    }
    ctx.shell.browsingMode = true;
    const rejected = await call('open_tab', { url: 'private' });
    assert.equal(rejected.isError, true);
    assert.match(rejected.content[0].text, /Only http and https/);
    assert.deepEqual(await call('list_tabs'), { content: [{ type: 'text', text: '{"tabs":[]}' }] });
    assert.deepEqual(observations, [
      ['list_tabs', 'error', 'browser_not_ready'],
      ['list_tabs', 'error', 'browser_not_ready'],
      ['open_tab', 'error', 'browser_not_ready'],
      ['open_tab', 'error', 'address_rejected'],
      ['list_tabs', 'ok', undefined],
    ]);
  });

  it('records each screenshot failure once and returns the next image and viewport without a reason', async (t) => {
    const { PageDriver } = await import('../../../../src/main/actions/driver.ts');
    const { ctx, call, observations } = await observedCommands(t);
    const shot = () => call('screenshot');
    const failure = (text: string) => ({ isError: true, content: [{ type: 'text', text }] });
    ctx.shell.browsingMode = false;
    assert.deepEqual(await shot(), failure('Browser not ready'));
    ctx.shell.browsingMode = true;
    assert.deepEqual(await shot(), failure('No active tab'));
    ctx.tabs.createTab('https://private.test/');
    const viewport = { width: 800, height: 600, dpr: 1, url: 'https://private.test/' };
    const sendResult = ctx.commands.sendResult.bind(ctx.commands);
    ctx.actions = new PageDriver({ worldEval: async () => viewport, sendResult } as any);
    const contents = ctx.tabs.getActiveView().webContents;
    contents.capturePage = async () => ({ isEmpty: () => true });
    const empty = failure('The page has no rendered pixels to capture');
    assert.deepEqual(await shot(), empty);
    assert.deepEqual(await shot(), empty);
    const pixels = Buffer.from('private');
    contents.capturePage = async () => ({ isEmpty: () => false, toPNG: () => pixels });
    const { content } = await shot();
    assert.ok(content[0].text.includes(JSON.stringify(viewport)));
    assert.deepEqual(content[1], { type: 'image', data: pixels.toString('base64'), mimeType: 'image/png' });
    assert.deepEqual(observations, [
      ['screenshot', 'error', 'browser_not_ready'],
      ['screenshot', 'error', 'tab_unavailable'],
      ['screenshot', 'error', 'empty_capture'],
      ['screenshot', 'error', 'empty_capture'],
      ['screenshot', 'ok', undefined],
    ]);
  });

  it('keeps tab and click classifications separate, without trusting page data or retrying partial input', async (t) => {
    const reasons: unknown[] = [];
    const prior = deps.localReporting;
    const begin =
      () =>
      (...args: unknown[]) =>
        reasons.push(args);
    deps.localReporting = { activity: { begin } };
    const data = { reason: 'private', outcome: 'native_input_unavailable', dispatched: ['private'] };
    const diagnostic = (outcome: string) => ({
      ok: true,
      data: { browserReply: { ok: outcome === 'completed', outcome, text: 'private', data } },
    });
    const failed = { ok: false, error: 'private' };
    const cases = [
      ['list_tabs', failed, 'browser_error'],
      ['list_tabs', { ...failed, tabReason: 'address_rejected' }, 'browser_error'],
      ['list_tabs', { ...failed, tabReason: 'tab_protection_failed' }, 'browser_error'],
      ['open_tab', failed, 'browser_error'],
      ['open_tab', { ...failed, tabReason: 'tab_not_found' }, 'browser_error'],
      ['open_tab', { ...failed, tabReason: 'tab_protection_failed' }, 'tab_protection_failed'],
      ['switch_tab', { ...failed, tabReason: 'tab_not_found' }, 'tab_not_found'],
      ['switch_tab', { ...failed, tabReason: 'tab_access_refused' }, 'tab_access_refused'],
      ['switch_tab', failed, 'browser_error'],
      ['read_console', { ...failed, tabReason: 'tab_unavailable' }, 'tab_unavailable'],
      ['read_console', { ...failed, tabReason: 'browser_not_ready' }, 'browser_not_ready'],
      ['read_network', { ...failed, tabReason: 'tab_unavailable' }, 'tab_unavailable'],
      ['read_network', { ...failed, tabReason: 'browser_not_ready' }, 'browser_not_ready'],
      ['read_console', failed, 'unknown'],
      ['read_console', { ...failed, tabReason: 'tab_not_found' }, 'unknown'],
      ['click', { ...failed, tabReason: 'tab_unavailable' }, 'unknown'],
      ['navigate', { ...failed, loadReason: 'load_failed' }, 'load_failed'],
      ['navigate', failed, 'unknown'],
      ['click', { ...failed, loadReason: 'load_failed' }, 'unknown'],
      ['browser_native_click', diagnostic('native_input_unavailable'), 'native_input_unavailable'],
      ['browser_native_click', diagnostic('partial_input'), 'partial_input'],
      ['browser_native_click', diagnostic('failed'), 'browser_error'],
      ['browser_native_click', diagnostic('private'), 'browser_error'],
      ['browser_native_click', failed, 'browser_error'],
      ['browser_eval', diagnostic('partial_input'), 'browser_error'],
      ['browser_native_click', diagnostic('completed'), undefined],
    ] as const;
    let calls = 0;
    t.mock.method(deps.commands, 'runLocal', async () => cases[calls++][1]);
    try {
      for (const [name, , reason] of cases) {
        const params = { name, arguments: { tab_id: 91, element: 7, extra: 'private' } };
        const { result } = await (await post({ jsonrpc: '2.0', method: 'tools/call', id: 1, params })).json();
        assert.equal(result.content[0].text, 'private');
        assert.equal(result.isError, !!reason);
      }
      assert.equal(calls, cases.length);
      assert.deepEqual(
        reasons,
        cases.map(([, , reason]) => [reason ? 'error' : 'ok', reason]),
      );
    } finally {
      deps.localReporting = prior;
    }
  });

  it('records one fixed outcome per screenshot without copying content, arguments or errors', async (t) => {
    const reasons: unknown[] = [];
    const prior = deps.localReporting;
    deps.localReporting = {
      activity: {
        begin:
          () =>
          (...args: unknown[]) =>
            reasons.push(args),
      },
    };
    const responses = [
      { ok: true, data: { screenshot: 'pixels' } },
      { ok: false, error: 'resize private page', captureReason: 'viewport_mismatch' },
      { ok: false, error: 'resize private page' },
      { ok: false, error: 'resize private page', captureReason: 'capture_timeout' },
      { ok: false, error: 'resize private page', tabReason: 'tab_not_found' },
    ];
    t.mock.method(deps.commands, 'runLocal', async () => responses.shift());
    const params = { name: 'screenshot', arguments: { extra: 'private' } };
    try {
      for (const id of [1, 2, 3, 4, 5]) {
        const result = await (await post({ jsonrpc: '2.0', method: 'tools/call', id, params })).json();
        if (id !== 1) assert.equal(result.result.content[0].text, 'resize private page');
      }
      assert.deepEqual(reasons, [
        ['ok', undefined],
        ['error', 'viewport_mismatch'],
        ['error', 'browser_error'],
        ['error', 'capture_timeout'],
        ['error', 'browser_error'],
      ]);
    } finally {
      deps.localReporting = prior;
    }
  });

  it('keeps control held until a timed-out command really ends', async () => {
    let finished = 0;
    let end: (r: object) => void = () => {};
    const slow: any = {
      ...deps,
      control: { beginLocalCommand: async () => () => finished++ },
      commands: { runLocal: () => new Promise((resolve) => (end = resolve)) },
    };
    mock.timers.enable({ apis: ['setTimeout'] });
    const marks: string[] = [];
    const reply = new LocalMcp(slow)['run']('s', 'screenshot', {}, (value) => marks.push(value));
    await new Promise((resolve) => setImmediate(resolve));
    mock.timers.tick(120_000);
    assert.match((await reply).error, /did not answer in time/);
    assert.deepEqual(marks, ['timeout']);
    assert.equal(finished, 0, 'still running, so still held');
    mock.timers.reset();
    end({ ok: false, data: null, error: 'late', captureReason: 'viewport_mismatch' });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(finished, 1);
    assert.deepEqual(marks, ['timeout']);
  });

  it('answers a notification with no body', async () => {
    assert.equal((await post({ jsonrpc: '2.0', method: 'notifications/initialized' })).status, 202);
  });

  it('releases the session lane when the client ends its session with DELETE /mcp', async () => {
    const released: string[] = [];
    const { currentLane } = await import('../../../../src/main/control/agent-tab.ts');
    deps.agentTab = { release: () => released.push(currentLane()) };
    const opened = await post(init);
    const session = opened.headers.get('mcp-session-id')!;
    const ended = await fetch(`http://127.0.0.1:${PORT}/mcp`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${mcp.token}`, 'Mcp-Session-Id': session },
    });
    assert.equal(ended.status, 200);
    assert.deepEqual(released, [`mcp-${session}`]);
  });
});
