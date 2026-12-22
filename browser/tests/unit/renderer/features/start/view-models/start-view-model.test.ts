/**
 * Unit tests for the Oya start page: it shows while the active tab is on it,
 * tells the shell (body.on-home), replays its arrival, and hands a task to
 * Ask unless it is empty or Ask is busy.
 */
import { describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import {
  StartViewModel,
  examplesIn,
} from '../../../../../../src/renderer/features/start/view-models/start-view-model.ts';
import { ShellViewModel } from '../../../../../../src/renderer/app/shell-view-model.ts';
import { fakeBridge } from '../../../support/bridge.ts';
import { CHIPS } from '../../../../../../src/renderer/features/start/model/constants.ts';

/** How long the page waits between asking how a started example is going. */
const POLL_MS = 2000;

/** A start page over a fake bridge, a real shell, and an Ask that records tasks. */
function start({ busy = false } = {}) {
  const fake = fakeBridge();
  const shell = new ShellViewModel(fake.bridge);
  const asked: string[] = [];
  const free: (() => void)[] = [];
  const state = { busy };
  /** An Ask that records tasks, and tells the start page when it is told its state moved. */
  const asker = {
    ask: (text: string) => void asked.push(text),
    busy: () => state.busy,
    onChange: (changed: () => void) => (free.push(changed), () => {}),
  };
  /** Ask finishes its task and says so. */
  const finish = () => ((state.busy = false), free.forEach((changed) => changed()));
  const vm = new StartViewModel({ bridge: fake.bridge, shell, asker });
  /** Reports one active tab, on the start page or on a site. */
  const activeTab = (home: boolean) =>
    fake.emit('onTabsUpdated', [{ id: 1, active: true, home, url: home ? '' : 'https://a.test/' }]);
  return { fake, shell, asked, vm, activeTab, finish };
}

describe('StartViewModel', () => {
  it('keeps Home in place when a popup becomes active, without replaying the arrival', () => {
    const { fake, vm, activeTab } = start();
    activeTab(true);
    fake.emit('onTabsUpdated', [
      { id: 1, active: false, home: true, shownBehindPopup: true, url: '' },
      { id: 2, active: true, home: false, url: 'about:blank' },
    ]);
    assert.equal(vm.state.home, true);
    assert.equal(vm.state.arrivals, 1);
  });

  it('shows exactly while the active tab is on the start page, and tells the shell', () => {
    const { shell, vm, activeTab } = start();
    activeTab(true);
    assert.equal(vm.state.home, true);
    assert.equal(shell.state.onHome, true);
    activeTab(false);
    assert.equal(vm.state.home, false);
    assert.equal(shell.state.onHome, false);
  });

  it('plays its arrival each time it comes back, not on every tab update', () => {
    const { vm, activeTab } = start();
    activeTab(true);
    activeTab(true);
    assert.equal(vm.state.arrivals, 1);
    activeTab(false);
    activeTab(true);
    assert.equal(vm.state.arrivals, 2);
  });

  it('hands a typed task to Ask, trimmed, so the box can clear', () => {
    const { asked, vm } = start();
    assert.equal(vm.ask('  Find Jordans on Amazon \n'), true);
    assert.deepEqual(asked, ['Find Jordans on Amazon']);
  });

  it('ignores an empty box', () => {
    const { asked, vm } = start();
    assert.equal(vm.ask('   '), false);
    assert.deepEqual(asked, []);
  });

  it('keeps the task while Ask is busy with another', () => {
    const { asked, vm } = start({ busy: true });
    assert.equal(vm.ask('a task'), false);
    assert.deepEqual(asked, []);
  });

  it('stops following the tab list on dispose', () => {
    const { fake, vm } = start();
    vm.dispose();
    assert.equal(fake.listeners('onTabsUpdated'), 0);
  });

  it('says Ask is busy when a task is refused, where the click used to vanish', () => {
    const { vm } = start({ busy: true });
    vm.ask('Read a page title');
    assert.equal(vm.state.busy, true);
  });

  it('does not call an empty box busy', () => {
    const { vm } = start({ busy: true });
    vm.ask('   ');
    assert.equal(vm.state.busy, false);
  });

  it('stops saying busy once a task goes', () => {
    const { vm, finish } = start({ busy: true });
    vm.ask('first');
    finish();
    assert.equal(vm.ask('second'), true);
    assert.equal(vm.state.busy, false);
  });

  it('stops saying busy as soon as Ask is free, without another click', () => {
    const { vm, finish } = start({ busy: true });
    vm.ask('Read a page title');
    finish();
    assert.equal(vm.state.busy, false);
  });

  it('stops saying busy when the page is arrived at again', () => {
    const { vm, activeTab } = start({ busy: true });
    activeTab(true);
    vm.ask('Read a page title');
    activeTab(false);
    activeTab(true);
    assert.equal(vm.state.busy, false);
  });

  it('says why an example the server starts did not start', async () => {
    const { fake, shell } = start();
    const bridge = { ...fake.bridge, playbooks: async () => ({ error: 'Sign in with Oya to run this example.' }) };
    const vm = new StartViewModel({
      bridge,
      shell,
      asker: { ask: () => {}, busy: () => false, onChange: () => () => {} },
    });
    await vm.showcase('availity');
    assert.equal(vm.state.notice, 'Sign in with Oya to run this example.');
  });

  it('says nothing once such an example has started, and asks the server for it by id', async () => {
    const { fake, shell } = start();
    const sent: unknown[] = [];
    const bridge = { ...fake.bridge, playbooks: async (command: unknown) => (sent.push(command), { id: 'run-1' }) };
    const vm = new StartViewModel({
      bridge,
      shell,
      asker: { ask: () => {}, busy: () => false, onChange: () => () => {} },
    });
    await vm.showcase('availity');
    assert.equal(vm.state.notice, '');
    assert.deepEqual(sent, [{ action: 'showcase', example: 'availity' }]);
    vm.dispose();
  });

  /** A start page whose started example reports `statuses` in turn, one per poll, on fake timers. */
  const following = (statuses: object[]) => {
    mock.timers.enable({ apis: ['setTimeout'] });
    const { fake, shell } = start();
    const playbooks = async ({ action }: Record<string, string>) =>
      action === 'status' ? statuses.shift() : { id: 'run-1' };
    const asker = { ask: () => {}, busy: () => false, onChange: () => () => {} };
    const vm = new StartViewModel({ bridge: { ...fake.bridge, playbooks } as never, shell, asker });
    /** One poll: the wait ends and the answer lands. */
    const poll = async () => (mock.timers.tick(POLL_MS), await new Promise((resolve) => setImmediate(resolve)));
    return { vm, poll };
  };

  it('says a started example is running, then that it finished', async () => {
    const { vm, poll } = following([{ status: 'running' }, { status: 'succeeded' }]);
    await vm.showcase('availity');
    await poll();
    assert.equal(vm.state.notice, 'Oya is running the example…');
    await poll();
    assert.equal(vm.state.notice, 'The example finished.');
    mock.timers.reset();
  });

  it("says why a started example failed, in the server's words", async () => {
    const { vm, poll } = following([{ status: 'failed', error: 'The portal did not answer.' }]);
    await vm.showcase('availity');
    await poll();
    assert.equal(vm.state.notice, 'The portal did not answer.');
    mock.timers.reset();
  });

  it('offers a way to add a key when an example is stopped at the free minutes, and takes it back on the next try', async () => {
    const used = { status: 'failed', error: 'Today’s 30 free minutes are used up.', errorCode: 'free_minutes_used' };
    const { vm, poll } = following([used]);
    await vm.showcase('carelon');
    assert.equal(vm.state.need, '');
    await poll();
    assert.deepEqual([vm.state.need, vm.state.notice], ['key', used.error]);
    vm.ask('read this page');
    assert.equal(vm.state.need, '');
    mock.timers.reset();
  });

  it('offers the sign-in to a signed-out person, and starts the example they asked for once they are signed in', async () => {
    const { fake, shell, activeTab } = start();
    const signedOut = { error: 'Sign in with Oya to run this example.', code: 'signed_out' };
    let answer: object = signedOut;
    const calls: unknown[] = [];
    const bridge = { ...fake.bridge, playbooks: async (command: unknown) => (calls.push(command), answer) };
    const opened: number[] = [];
    const asker = { ask: () => {}, busy: () => false, onChange: () => () => {}, signIn: () => void opened.push(1) };
    const vm = new StartViewModel({ bridge, shell, asker });
    activeTab(true);
    await vm.showcase('carelon');
    assert.deepEqual([vm.state.need, vm.state.notice], ['signIn', signedOut.error]);
    vm.signIn();
    answer = { error: 'stopped here' };
    shell.setConnected(true);
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual([opened, calls.length, vm.state.need], [[1], 2, '']);
    shell.setConnected(false);
    shell.setConnected(true);
    assert.equal(calls.length, 2, 'the example is not started again by a later reconnect');
  });

  it('gives a signed-out person the same sign-in offer for a web example, and asks it once they are signed in', async () => {
    const { fake, shell, asked, activeTab } = start();
    let answer: object = { error: 'Sign in with Oya to run this example.', code: 'signed_out' };
    const bridge = { ...fake.bridge, playbooks: async () => answer };
    const asker = { ask: (text: string) => void asked.push(text), busy: () => false, onChange: () => () => {} };
    const vm = new StartViewModel({ bridge, shell, asker });
    activeTab(true);
    await vm.example('read the title');
    assert.deepEqual([vm.state.need, asked], ['signIn', []]);
    shell.setConnected(true);
    assert.deepEqual([vm.state.need, asked], ['', ['read the title']]);
    answer = {};
    await vm.example('find a bottle');
    assert.deepEqual(asked, ['read the title', 'find a bottle']);
  });

  it('forgets the example a signed-out person asked for once they leave the start page or pick another chip', async () => {
    const { fake, shell, activeTab } = start();
    const calls: unknown[] = [];
    const signedOut = { error: 'Sign in with Oya to run this example.', code: 'signed_out' };
    const bridge = { ...fake.bridge, playbooks: async (command: unknown) => (calls.push(command), signedOut) };
    const asker = { ask: () => {}, busy: () => false, onChange: () => () => {} };
    const vm = new StartViewModel({ bridge, shell, asker });
    activeTab(true);
    await vm.showcase('carelon');
    activeTab(false);
    activeTab(true);
    shell.setConnected(true);
    shell.setConnected(false);
    await vm.showcase('carelon');
    vm.choose('web');
    assert.deepEqual([vm.state.need, vm.state.notice], ['', '']);
    shell.setConnected(true);
    assert.equal(calls.length, 2, 'only the two clicks reached the server');
  });

  it('opens the Assistant on its model card from "Add your own key"', () => {
    const { fake, shell } = start();
    const opened: number[] = [];
    const asker = { ask: () => {}, busy: () => false, onChange: () => () => {}, addKey: () => void opened.push(1) };
    new StartViewModel({ bridge: fake.bridge, shell, asker }).addKey();
    assert.deepEqual(opened, [1]);
  });

  it('says a failed call in its own words rather than nothing', async () => {
    const { fake, shell } = start();
    const bridge = { ...fake.bridge, playbooks: () => Promise.reject(new Error('Could not reach Oya.')) };
    const vm = new StartViewModel({
      bridge,
      shell,
      asker: { ask: () => {}, busy: () => false, onChange: () => () => {} },
    });
    await vm.showcase('availity');
    assert.equal(vm.state.notice, 'Could not reach Oya.');
  });

  it('starts on All, shows a chosen chip, and is back on All after leaving and returning', () => {
    const { vm, activeTab } = start();
    activeTab(true);
    assert.equal(vm.state.category, 'all');
    vm.choose('web');
    assert.equal(vm.state.category, 'web');
    activeTab(false);
    activeTab(true);
    assert.equal(vm.state.category, 'all');
  });

  it('lists every example under All, prior authorization first, and only its own under each chip', () => {
    const shown = (category: Parameters<typeof examplesIn>[0]) => examplesIn(category).map(({ name }) => name);
    const web = ['Read a page title', 'Amazon product search'];
    const portals = ['Carelon', 'RadMD', 'Availity'];
    assert.deepEqual(shown('all'), [...portals, ...web]);
    assert.deepEqual(shown('web'), web);
    assert.deepEqual(shown('prior-auth'), portals);
  });

  it('has no chip with nothing under it', () => {
    for (const { id } of CHIPS) assert.ok(examplesIn(id).length, id);
  });
});
