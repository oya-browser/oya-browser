/** Native validation enforces preflight, exact tab ownership, stop and control gates without a network or debugger. */
import { it } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { normalizeDraft } from '../../../../src/workflow/index.ts';
import { validateNative } from '../../../../src/main/workflow/native-validation.ts';
import type { NativeValidationDeps } from '../../../../src/main/workflow/native-validation.ts';
import type { WorkerMessage } from '../../../../src/main/workflow/runs.ts';

/** One hermetic application boundary; any debugging access is fatal. */
function fixture(steps: unknown[], options = {}) {
  const calls: unknown[][] = [];
  const tabs: any[] = [];
  const events: WorkerMessage[] = [];
  let finish!: (message: WorkerMessage) => void;
  const done = new Promise<WorkerMessage>((resolve) => {
    finish = resolve;
  });
  const state = {
    human: false,
    paint: async () => {},
    /** Where the target can be pressed, or `{ failed }`. */
    point: (): unknown => ({ x: 5, y: 5 }),
    /** The page's address and title. */
    page: { url: '', title: 'Shop' },
    /** Loading an address in the tab. */
    load: async () => {},
    hover: async () => true,
    /** Whether the page took the watched key; null when it never saw it. */
    taken: (): boolean | null => true,
    read: async () => ({ count: 1, recorded: true, editable: true, reference: '7', value: 'hello' }),
    locate: async () => ({ ok: true, data: { x: 5, y: 5 } }),
  };
  const driver: any = {
    deps: {
      pullCookiesFor: async () => {},
      worldEval: async (...args) => {
        calls.push(['read', args[0]]);
        const code = String(args[1]);
        if (code.includes('defaultPrevented')) return state.taken();
        if (code.includes('const strategies')) return state.read();
        if (code.includes('return slot.pointerReached')) return state.hover();
        if (code.includes('elementFromPoint')) return state.point();
        if (code.includes('return {type:')) return { type: 'text' };
        return true;
      },
    },
    locate: async () => state.locate(),
    mouse: { move: async (view) => calls.push(['move', view]) },
    keyboard: {
      press: async (_view, key) => calls.push(['key', key]),
      clear: async (view) => calls.push(['clear', view]),
      type: async (view, text) => calls.push(['type', view, text]),
    },
  };
  const deps: NativeValidationDeps = {
    draft: normalizeDraft({ steps }),
    options,
    driver,
    event: (message) => {
      events.push(message);
      if (message.type === 'finished') finish(message);
    },
    control: {
      snapshot: () => ({ mode: state.human ? 'human' : 'agent' }),
      change: async () => {},
      localClient: (delta) => calls.push(['client', delta]),
      beginLocalCommand: async () => {
        if (state.human) throw new Error('Automation paused for human control');
        calls.push(['begin']);
        return () => {
          calls.push(['end']);
        };
      },
    },
    tabs: () => tabs,
    createTab: (url) => {
      const webContents = Object.assign(new EventEmitter(), {
        isDestroyed: () => false,
        getURL: () => state.page.url || url,
        getTitle: () => state.page.title,
        getZoomFactor: () => 1,
        capturePage: () => state.paint(),
        loadURL: () => (calls.push(['load']), state.load()),
        sendInputEvent: (event) => calls.push(['input', event.type]),
      });
      Object.defineProperty(webContents, 'debugger', {
        get: () => {
          throw new Error('Debugger forbidden');
        },
      });
      const tab = { id: tabs.length + 1, title: 'Run', url, view: { webContents }, ready: Promise.resolve() };
      tabs.push(tab);
      calls.push(['open', tab.id]);
      return tab.id;
    },
    closeTab: (id) => {
      calls.push(['close', id]);
    },
    showTab: (id) => calls.push(['show', id]),
    leftOpen: new Set(),
  };
  return { deps, calls, tabs, events, done, state };
}
/** Let the scheduled native run reach its next async boundary. */
const turn = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

const dialog = [
  { action: 'pause', ms: 500 },
  { action: 'click', candidates: [{ kind: 'css', value: '#option' }] },
];

it('waits the full pause outside command admission before selecting the option once', async (t) => {
  const f = fixture(dialog);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  await validateNative(f.deps);
  await turn();
  t.mock.timers.tick(499);
  await turn();
  assert.equal(f.calls.filter(([op]) => op === 'begin').length, 1);
  assert.equal(f.calls.filter(([op]) => op === 'end').length, 1);
  assert.ok(!f.calls.some(([op]) => op === 'move' || op === 'input'));
  t.mock.timers.tick(1);
  await turn();
  await elapse(t, f, 100);
  assert.equal((await f.done).status, 'succeeded');
  assert.deepEqual(
    f.calls.filter(([op]) => op === 'input'),
    [
      ['input', 'mouseDown'],
      ['input', 'mouseUp'],
    ],
  );
});

it('disposal during a timed pause releases the run immediately, without input', async (t) => {
  const f = fixture(dialog);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const run = await validateNative(f.deps);
  await turn();
  run.dispose();
  assert.equal((await f.done).status, 'stopped');
  assert.deepEqual(f.calls.at(-1), ['client', -1]);
  assert.ok(!f.calls.some(([op]) => op === 'input'));
});

it('rechecks human control after a pause before dispatching the click', async (t) => {
  const f = fixture(dialog);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  await validateNative(f.deps);
  await turn();
  f.state.human = true;
  t.mock.timers.tick(500);
  assert.equal((await f.done).status, 'failed');
  assert.ok(!f.calls.some(([op]) => op === 'input'));
});

it('rejects unsupported later steps before control, tab, or native work', async () => {
  const f = fixture([
    { action: 'navigate', url: 'https://example.test' },
    { action: 'upload_file', file: 'secret', candidates: [{ kind: 'css', value: '#file' }] },
  ]);
  await assert.rejects(validateNative(f.deps), /absolute file path/);
  assert.deepEqual(f.calls, []);
});
it('rejects unsupported locators and missing variables without taking human control', async () => {
  const f = fixture([{ action: 'click', candidates: [{ kind: 'css', value: 'button' }] }]);
  f.deps.draft.steps[0].candidates[0].kind = 'unknown';
  f.deps.control.snapshot = () => ({ mine: true, mode: 'human' });
  f.deps.control.change = async () => {
    throw new Error('Must not reclaim control');
  };
  await assert.rejects(validateNative(f.deps), /Invalid locator candidate/);
  const missing = fixture([{ action: 'type', text: '{{secret}}', candidates: [{ kind: 'css', value: '#field' }] }]);
  await assert.rejects(validateNative(missing.deps), /Missing variable/);
  assert.deepEqual(missing.calls, []);
});
it('clears empty replacement text and types only into the exact run tab', async () => {
  const f = fixture([{ action: 'type', text: '', candidates: [{ kind: 'css', value: '#field' }] }]);
  await validateNative(f.deps);
  assert.equal((await f.done).status, 'succeeded');
  assert.deepEqual(
    f.calls.filter((c) => c[0] === 'clear'),
    [['clear', f.tabs[0].view]],
  );
  assert.deepEqual(
    f.calls.filter((c) => c[0] === 'input'),
    [
      ['input', 'mouseDown'],
      ['input', 'mouseUp'],
    ],
  );
  assert.equal(f.calls.filter((c) => c[0] === 'type').length, 0);
  assert.deepEqual(
    f.calls.filter((c) => c[0] === 'client'),
    [
      ['client', 1],
      ['client', -1],
    ],
  );
});
it('reports input failure as outcome unknown and never replays input', async () => {
  const f = fixture([{ action: 'type', text: 'hello', candidates: [{ kind: 'css', value: '#field' }] }]);
  f.deps.driver.keyboard.type = async () => {
    f.calls.push(['failure']);
    throw new Error('Transport ended');
  };
  await validateNative(f.deps);
  assert.equal((await f.done).status, 'outcome-unknown');
  assert.equal(f.calls.filter((c) => c[0] === 'failure').length, 1);
  assert.equal(f.calls.filter((c) => c[0] === 'begin').length, f.calls.filter((c) => c[0] === 'end').length);
});
it('stop during an awaited target read prevents native input dispatch', async () => {
  const f = fixture([{ action: 'type', text: 'hello', candidates: [{ kind: 'css', value: '#field' }] }]);
  let release!: () => void;
  f.state.read = async () => {
    await new Promise<void>((r) => {
      release = r;
    });
    return { count: 1, recorded: true, editable: true, reference: '7', value: 'hello' };
  };
  const run = await validateNative(f.deps);
  await turn();
  run.control('stop');
  release();
  assert.equal((await f.done).status, 'stopped');
  assert.equal(f.calls.filter((c) => c[0] === 'click').length, 0);
});
it('replacement tabs cannot inherit an old run tab capability', async () => {
  const f = fixture([{ action: 'type', text: 'hello', candidates: [{ kind: 'css', value: '#field' }] }]);
  f.state.read = async () => {
    f.tabs[0] = { ...f.tabs[0] };
    return { count: 1, recorded: true, editable: true, reference: '7', value: 'hello' };
  };
  await validateNative(f.deps);
  assert.equal((await f.done).status, 'failed');
  assert.equal(f.calls.filter((c) => c[0] === 'click').length, 0);
});
it('stop while compositor geometry settles prevents all native pointer input', async () => {
  const f = fixture([{ action: 'click', candidates: [{ kind: 'css', value: '#field' }] }]);
  let release!: () => void;
  f.state.paint = () =>
    new Promise<void>((resolve) => {
      release = resolve;
    });
  const run = await validateNative(f.deps);
  await turn();
  assert.equal(typeof release, 'function');
  run.control('stop');
  release();
  assert.equal((await f.done).status, 'stopped');
  assert.equal(f.calls.filter((call) => ['move', 'input'].includes(String(call[0]))).length, 0);
});
it('never presses a button when native movement has not reached the exact node', async (t) => {
  const f = fixture([{ action: 'click', candidates: [{ kind: 'css', value: '#field' }] }]);
  t.mock.timers.enable({ apis: ['Date'], now: 1000 });
  f.state.hover = async () => {
    t.mock.timers.tick(10000);
    return false;
  };
  await validateNative(f.deps);
  assert.equal((await f.done).status, 'failed');
  assert.equal(f.calls.filter((call) => call[0] === 'input').length, 0);
});
it('resume after human takeover refuses admission without reclaiming control', async () => {
  const f = fixture([
    { action: 'checkpoint' },
    { action: 'type', text: 'hello', candidates: [{ kind: 'css', value: '#field' }] },
  ]);
  const run = await validateNative(f.deps);
  await turn();
  f.state.human = true;
  run.control('resume');
  assert.equal((await f.done).status, 'failed');
  assert.equal(f.calls.filter((c) => c[0] === 'click').length, 0);
});
it('stop immediately after start opens no tab and releases its local client', async () => {
  const f = fixture([{ action: 'checkpoint' }]);
  const run = await validateNative(f.deps);
  run.dispose();
  assert.equal((await f.done).status, 'stopped');
  assert.deepEqual(f.calls, [
    ['client', 1],
    ['client', -1],
  ]);
});
it('evidence requests report safe omission without collecting secret pixels', async () => {
  const f = fixture([{ action: 'assert_value', expected: 'hello', candidates: [{ kind: 'css', value: '#field' }] }], {
    evidence: true,
  });
  await validateNative(f.deps);
  assert.equal((await f.done).status, 'succeeded');
  assert.ok(
    f.events.some((e) => e.event?.kind === 'evidence' && String(e.event.message).includes('Screenshot omitted')),
  );
});

it('snapshots draft and options before scheduling so callers cannot append unsupported actions', async () => {
  const f = fixture([{ action: 'type', text: '{{value}}', candidates: [{ kind: 'css', value: '#field' }] }], {
    vars: { value: 'original' },
  });
  const run = await validateNative(f.deps);
  f.deps.draft.steps[0].action = 'upload_file';
  f.deps.draft.steps.push(normalizeDraft({ steps: [{ action: 'upload_file', file: 'secret' }] }).steps[0]);
  f.deps.options.vars!.value = 'changed';
  assert.equal((await f.done).status, 'succeeded');
  assert.equal(
    f.calls
      .filter((c) => c[0] === 'type')
      .map((c) => c[2])
      .join(''),
    'original',
  );
  run.dispose();
});

/** One click, with a timeout short enough to run out in a test. */
const click = (timeout = 60000) => [{ action: 'click', timeout, candidates: [{ kind: 'css', value: '#go' }] }];
/** How many presses reached the page. */
const presses = (f: ReturnType<typeof fixture>) =>
  f.calls.filter(([op, type]) => op === 'input' && type === 'mouseDown');

for (const failed of [
  'something on the page covers its target.',
  'its target is disabled.',
  'the page was not ready in time.',
])
  it(`waits while ${failed}`, async () => {
    const f = fixture(click());
    let tries = 0;
    f.state.point = () => (++tries < 3 ? { failed } : { x: 5, y: 5 });
    await validateNative(f.deps);
    assert.equal((await f.done).status, 'succeeded');
    assert.equal(presses(f).length, 1);
  });

it('waits for a target that is still moving, and for a page that cannot be captured yet', async () => {
  const f = fixture(click());
  let [x, paints] = [100, 0];
  f.state.point = () => ({ x: (x = Math.max(5, x - 30)), y: 5 });
  f.state.paint = async () => {
    if (++paints === 1) throw new Error('UnknownVizError');
  };
  await validateNative(f.deps);
  assert.equal((await f.done).status, 'succeeded');
  assert.equal(presses(f).length, 1);
});

/** Runs steps that can never succeed, with the clock past every timeout, and answers how the run ended. */
async function runOut(t: any, steps: unknown[], arrange: (f: ReturnType<typeof fixture>) => void) {
  const f = fixture(steps);
  arrange(f);
  let now = 1000;
  t.mock.method(Date, 'now', () => (now += 20000));
  t.mock.method(console, 'error', () => {});
  await validateNative(f.deps);
  return { ...(await f.done), presses: presses(f).length };
}
const target = [{ kind: 'css', value: '#go' }];
const reasons: [string, unknown, (f: ReturnType<typeof fixture>) => void, string][] = [
  [
    'nothing matches',
    click()[0],
    (f) => (f.state.read = async () => ({ count: 0 }) as any),
    'Step 1 did not run: nothing on the page matches its target. Pick the target again.',
  ],
  [
    'several match',
    click()[0],
    (f) => (f.state.read = async () => ({ count: 3 }) as any),
    'Step 1 did not run: 3 elements match its target. Pick a more specific one.',
  ],
  [
    'it stays covered',
    click()[0],
    (f) => (f.state.point = () => ({ failed: 'something on the page covers its target.' })),
    'Step 1 did not run: something on the page covers its target.',
  ],
  [
    'Electron fails in its own words',
    click()[0],
    (f) => (f.state.paint = async () => Promise.reject(Error('UnknownVizError'))),
    'Step 1 did not run: the page was not ready in time.',
  ],
  [
    'the page is another one',
    { action: 'assert_page', expected: 'https://shop.test/cart?token=1' },
    (f) => (f.state.page.url = 'https://shop.test/login?secret=2'),
    'Step 1 did not pass: the page is shop.test/login, not shop.test/cart.',
  ],
  [
    'the text is different',
    { action: 'assert_text', expected: 'x', candidates: target },
    () => {},
    'Step 1 did not pass: its target does not have the expected text.',
  ],
];
for (const [name, step, arrange, error] of reasons)
  it(`says why a step never ran: ${name}`, async (t) => {
    const end = await runOut(t, [step], arrange);
    assert.deepEqual([end.status, end.error, end.presses], ['failed', error, 0]);
  });

it('ends at once, in the engine’s words, when a capability is missing', async () => {
  const f = fixture(click());
  f.state.read = async () => Promise.reject(new Error('Unsupported rotated native frame input'));
  await validateNative(f.deps);
  assert.match(String((await f.done).error), /Unsupported rotated/);
});

it('says a click may have gone through once it was sent, and never sends it again', async (t) => {
  t.mock.method(console, 'error', () => {});
  const f = fixture(click());
  f.deps.createTab = ((create) => (url: string) => {
    const id = create(url);
    f.tabs[0].view.webContents.sendInputEvent = (event: any) => {
      f.calls.push(['input', event.type]);
      throw new Error('Object has been destroyed');
    };
    return id;
  })(f.deps.createTab);
  await validateNative(f.deps);
  const end = await f.done;
  assert.equal(end.status, 'outcome-unknown');
  assert.equal(end.error, 'Step 1 may have gone through. The browser lost track after sending it.');
  assert.equal(presses(f).length, 1);
});

/** The run's next pause. */
const pauses = (f: ReturnType<typeof fixture>) => f.events.filter((e) => e.event?.status === 'paused');
const untilPaused = async (f: ReturnType<typeof fixture>, count: number) => {
  await until(() => pauses(f).length >= count);
};

it('waits for the person on a bot check, asks again while it is still there, then goes on', async (t) => {
  const f = fixture(click());
  let now = 1000;
  t.mock.method(Date, 'now', () => (now += 5000));
  f.state.page = { url: 'https://www.google.com/sorry/index', title: 'https://www.google.com/search' };
  const run = await validateNative(f.deps);
  await untilPaused(f, 1);
  assert.match(String(pauses(f)[0].event!.notice), /www\.google\.com shows a bot check/);
  run.control('resume');
  await untilPaused(f, 2);
  assert.match(String(pauses(f)[1].event!.notice), /still there/);
  assert.equal(presses(f).length, 0);
  f.state.page = { url: 'https://www.google.com/search', title: 'Results' };
  run.control('resume');
  assert.equal((await f.done).status, 'succeeded');
  assert.equal(presses(f).length, 1);
});

it('never succeeds on a bot check its last step led to', async (t) => {
  const f = fixture(click());
  let now = 1000;
  t.mock.method(Date, 'now', () => (now += 5000));
  f.deps.event = ((event) => (message: WorkerMessage) => {
    if (message.event?.status === 'passed') f.state.page = { url: 'https://shop.test/', title: 'Just a moment...' };
    event(message);
  })(f.deps.event);
  const run = await validateNative(f.deps);
  await untilPaused(f, 1);
  run.control('stop');
  assert.equal((await f.done).status, 'stopped');
});

it('succeeds when the person closes the run’s tab after its last step', async () => {
  const f = fixture(click());
  f.deps.event = ((event) => (message: WorkerMessage) => {
    if (message.event?.status === 'passed') f.tabs[0].view.webContents = undefined;
    event(message);
  })(f.deps.event);
  await validateNative(f.deps);
  assert.equal((await f.done).status, 'succeeded');
});

it('fails, and says why, when the person closes it instead of answering its bot check', async (t) => {
  const f = fixture(click());
  let now = 1000;
  t.mock.method(Date, 'now', () => (now += 5000));
  f.state.page = { url: 'https://www.google.com/sorry/index', title: '' };
  const run = await validateNative(f.deps);
  await untilPaused(f, 1);
  f.tabs[0].view.webContents = undefined;
  run.control('resume');
  const end = await f.done;
  assert.deepEqual(
    [end.status, end.error],
    ['failed', 'The tab with the bot check was closed before it was answered.'],
  );
});

it('never succeeds when the bot check its last step led to is closed', async (t) => {
  const f = fixture(click());
  let now = 1000;
  t.mock.method(Date, 'now', () => (now += 5000));
  f.deps.event = ((event) => (message: WorkerMessage) => {
    if (message.event?.status === 'passed') f.state.page = { url: 'https://shop.test/', title: 'Just a moment...' };
    event(message);
  })(f.deps.event);
  const run = await validateNative(f.deps);
  await untilPaused(f, 1);
  f.tabs[0].view.webContents = undefined;
  run.control('resume');
  assert.equal((await f.done).status, 'failed');
});

it('says it is paused when Pause is pressed while a step waits, and goes on from there', async () => {
  const f = fixture(click());
  let covered = true;
  f.state.point = () => (covered ? { failed: 'something on the page covers its target.' } : { x: 5, y: 5 });
  const run = await validateNative(f.deps);
  await turn();
  await turn();
  run.control('pause');
  await untilPaused(f, 1);
  covered = false;
  run.control('resume');
  assert.equal((await f.done).status, 'succeeded');
  assert.equal(presses(f).length, 1);
});

/** A recorded arrow through suggestions, then the Enter that picks one. */
const arrowThenEnter = (more = {}) => [
  { action: 'press_key', key: 'ArrowDown', answered: true, timeout: 1000, ...more },
  { action: 'press_key', key: 'Enter' },
];
/** The keys a run pressed, in order. */
const keys = (f) => f.calls.filter(([op]) => op === 'key').map(([, key]) => key);

it('presses a recorded arrow until the page takes it, and only then goes on', async () => {
  const f = fixture(arrowThenEnter({ timeout: 10000 }));
  const answers = [false, false, true];
  f.state.taken = () => answers.shift() ?? true;
  await validateNative(f.deps);
  assert.equal((await f.done).status, 'succeeded');
  assert.deepEqual(keys(f), ['ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter']);
});

it('fails in plain words, without pressing Enter, when the page never takes the arrow', async () => {
  const f = fixture(arrowThenEnter());
  f.state.taken = () => false;
  await validateNative(f.deps);
  const end = await f.done;
  assert.deepEqual(
    [end.status, end.error],
    ['failed', 'Step 1 did not run: the page did not respond to the arrow key in time.'],
  );
  assert.ok(!keys(f).includes('Enter'));
});

it('never presses an arrow twice when it cannot tell whether the page took it', async () => {
  const f = fixture(arrowThenEnter());
  f.state.taken = () => null;
  await validateNative(f.deps);
  assert.equal((await f.done).status, 'outcome-unknown');
  assert.deepEqual(keys(f), ['ArrowDown']);
});

it('stops between two tries of an arrow the page ignores', async () => {
  const f = fixture(arrowThenEnter({ timeout: 10000 }));
  const run = await validateNative(f.deps);
  f.state.taken = () => (run.control('stop'), false);
  assert.notEqual((await f.done).status, 'succeeded');
  assert.deepEqual(keys(f), ['ArrowDown']);
});

it('presses an arrow added by hand once, whatever the page does with it', async () => {
  const f = fixture(arrowThenEnter({ answered: undefined }));
  f.state.taken = () => false;
  await validateNative(f.deps);
  assert.equal((await f.done).status, 'succeeded');
  assert.deepEqual(keys(f), ['ArrowDown', 'Enter']);
});

/** A click in the tab recorded as `tab`. */
const clickIn = (tab: string, more = {}) => ({
  ...{ action: 'click', tab, candidates: [{ kind: 'css', value: '#go' }] },
  ...more,
});
/** The tabs a run put in view, in order. */
const shown = (f: ReturnType<typeof fixture>) => f.calls.filter(([op]) => op === 'show').map(([, id]) => id);
/** Turns of the event loop a run may take to get somewhere; far more than any needs. */
const MAX_TURNS = 1e6;
/** Waits for a run to get somewhere, on the real clock. */
async function until(met: () => boolean) {
  for (let i = 0; !met(); i++) await (assert.ok(i < MAX_TURNS, 'the run never got there'), turn());
}

it('puts each step’s own tab in view before acting in it, while the run holds the browser', async () => {
  const f = fixture([clickIn('main'), clickIn('tab-1'), clickIn('main')]);
  await validateNative(f.deps);
  assert.equal((await f.done).status, 'succeeded');
  assert.deepEqual(shown(f), [1, 2, 1]);
  const gate = f.calls.map(([op]) => op).filter((op) => ['begin', 'show', 'end'].includes(String(op)));
  const each = ['begin', 'show', 'end'];
  assert.deepEqual(gate, ['begin', 'end', ...each, ...each, ...each]);
});

it('does not pull the person back to the step’s tab on every retry', async () => {
  const f = fixture([clickIn('main')]);
  let reads = 0;
  const found = f.state.read;
  f.state.read = async () => ({ ...(await found()), count: ++reads > 3 ? 1 : 0 });
  await validateNative(f.deps);
  assert.equal((await f.done).status, 'succeeded');
  assert.equal(reads, 4);
  assert.deepEqual(shown(f), [1]);
});

it('shows the step’s tab again after the person continues a paused step', async () => {
  const f = fixture([clickIn('main')]);
  const found = f.state.read;
  f.state.read = async () => ({ ...(await found()), count: 0 });
  const run = await validateNative(f.deps);
  await until(() => shown(f).length === 1);
  run.control('pause');
  await until(() => f.events.some((e: any) => e.event?.status === 'paused'));
  f.state.read = found;
  run.control('resume');
  assert.equal((await f.done).status, 'succeeded');
  assert.deepEqual(shown(f), [1, 1]);
});

it('never moves the view while a person holds the browser', async () => {
  const f = fixture([clickIn('main'), clickIn('tab-1')]);
  f.state.paint = async () => void (f.state.human = true);
  await validateNative(f.deps);
  assert.notEqual((await f.done).status, 'succeeded');
  assert.deepEqual(shown(f), [1]);
});

/** Lets time pass `ms` at a time until the run ends, or for `ticks` of them. */
async function elapse(t: any, f: ReturnType<typeof fixture>, ms: number, ticks?: number) {
  let ended = false;
  void f.done.then(() => (ended = true));
  for (let i = 0; i < (ticks ?? 100) && !ended; i++) {
    for (let j = 0; j < 5; j++) await turn();
    t.mock.timers.tick(ms);
  }
  assert.ok(ended || ticks, 'the run never ended');
}

it('a page that never paints fails the step in plain words, with no click', async (t) => {
  const f = fixture([clickIn('main', { timeout: 15000 })]);
  f.state.paint = () => new Promise(() => {});
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  await validateNative(f.deps);
  await elapse(t, f, 1000);
  const result: any = await f.done;
  assert.equal(result.status, 'failed');
  assert.match(result.error, /the page was not ready in time/);
  assert.ok(!f.calls.some(([op]) => op === 'input'));
  assert.equal(f.calls.filter(([op]) => op === 'begin').length, f.calls.filter(([op]) => op === 'end').length);
});

it('Stop ends a run whose page never paints', async (t) => {
  const f = fixture([clickIn('main', { timeout: 60000 })]);
  let asked = 0;
  f.state.paint = () => (asked++, new Promise(() => {}));
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const run = await validateNative(f.deps);
  await until(() => asked === 1);
  run.control('stop');
  await turn();
  t.mock.timers.tick(5000);
  assert.equal((await f.done).status, 'stopped');
  assert.equal(asked, 1);
  assert.ok(!f.calls.some(([op]) => op === 'input'));
});

/** A page that never answers again. */
const frozen = (): Promise<never> => new Promise(() => {});
/** Every command slot the run took was given back. */
const balanced = (f: ReturnType<typeof fixture>) =>
  assert.equal(f.calls.filter(([op]) => op === 'begin').length, f.calls.filter(([op]) => op === 'end').length);

it('a page stuck in its own script fails the step instead of holding the run', async (t) => {
  const f = fixture(click(15000));
  f.state.read = frozen;
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  await validateNative(f.deps);
  await elapse(t, f, 1000);
  const end = await f.done;
  assert.deepEqual([end.status, end.error], ['failed', 'Step 1 did not run: the page was not ready in time.']);
  assert.ok(Date.now() <= 25000, 'the step ran far past its timeout');
  assert.equal(presses(f).length, 0);
  balanced(f);
});

it('goes on with a page that answers again before the step’s timeout', async (t) => {
  const f = fixture(click(15000));
  const answer = f.state.read;
  let reads = 0;
  f.state.read = () => (++reads === 1 ? frozen() : answer());
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  await validateNative(f.deps);
  await elapse(t, f, 1000);
  assert.equal((await f.done).status, 'succeeded');
  assert.equal(presses(f).length, 1);
});

it('a page that gets stuck while being typed into is an unknown outcome, never typed again', async (t) => {
  const f = fixture([{ action: 'type', text: 'hi', candidates: target }]);
  let typed = 0;
  f.deps.driver.keyboard.type = () => (typed++, frozen());
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  await validateNative(f.deps);
  await elapse(t, f, 500);
  assert.equal((await f.done).status, 'outcome-unknown');
  assert.equal(typed, 1);
  balanced(f);
});

for (const [where, freeze] of [
  ['reading', (f) => (f.state.read = frozen)],
  ['painting', (f) => (f.state.paint = frozen)],
] as [string, (f: ReturnType<typeof fixture>) => void][])
  it(`Stop ends a run stuck while ${where} within a second, and nothing is sent after it`, async (t) => {
    const f = fixture(click());
    freeze(f);
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
    const run = await validateNative(f.deps);
    for (let i = 0; i < 20; i++) await turn();
    run.control('stop');
    const before = Date.now();
    await elapse(t, f, 100);
    assert.equal((await f.done).status, 'stopped');
    assert.ok(Date.now() - before <= 1000);
    assert.equal(presses(f).length, 0);
    balanced(f);
  });

it('puts the tab with the bot check in view before asking, though the next step runs in another', async (t) => {
  const f = fixture([clickIn('main'), clickIn('tab-1')]);
  let now = 1000;
  t.mock.method(Date, 'now', () => (now += 5000));
  f.deps.event = ((event) => (message: WorkerMessage) => {
    if (message.event?.status === 'passed')
      Object.assign(f.tabs[0].view.webContents, {
        getURL: () => 'https://shop.test/',
        getTitle: () => 'Just a moment...',
      });
    if (message.event?.status === 'paused') f.calls.push(['paused']);
    event(message);
  })(f.deps.event);
  const run = await validateNative(f.deps);
  await untilPaused(f, 1);
  const order = f.calls.filter(([op]) => op === 'show' || op === 'paused');
  assert.deepEqual(order, [['show', 1], ['show', 2], ['show', 1], ['paused']]);
  run.control('stop');
  await f.done;
  balanced(f);
});

it('asks about a bot check without moving the view of a person who has the browser', async (t) => {
  const f = fixture(click());
  let now = 1000;
  t.mock.method(Date, 'now', () => (now += 5000));
  f.deps.event = ((event) => (message: WorkerMessage) => {
    if (message.event?.status === 'passed') {
      f.state.page = { url: 'https://shop.test/', title: 'Just a moment...' };
      f.state.human = true;
    }
    event(message);
  })(f.deps.event);
  const run = await validateNative(f.deps);
  await untilPaused(f, 1);
  assert.deepEqual(shown(f), [1]);
  run.control('stop');
  assert.equal((await f.done).status, 'stopped');
});

it('closes at the next run the tabs its pages opened, and no others', async () => {
  const f = fixture(click());
  const opened = (id: number, more: object) => f.tabs.push({ id, view: {}, ...more });
  f.deps.event = ((event) => (message: WorkerMessage) => {
    if (message.event?.status === 'passed') {
      opened(10, { openerId: 1 });
      opened(11, { openerId: 10 });
      opened(12, { openerId: 1, pinned: true });
      opened(13, { openerId: 99 });
      opened(14, {});
    }
    event(message);
  })(f.deps.event);
  await validateNative(f.deps);
  assert.equal((await f.done).status, 'succeeded');
  assert.ok(!f.calls.some(([op]) => op === 'close'), 'results stay until the next run');
  opened(15, { openerId: 1 });
  let finish!: (message: WorkerMessage) => void;
  const again = new Promise<WorkerMessage>((resolve) => (finish = resolve));
  await validateNative({ ...f.deps, event: (message) => message.type === 'finished' && finish(message) });
  assert.equal((await again).status, 'succeeded');
  assert.deepEqual(
    f.calls.filter(([op]) => op === 'close').map(([, id]) => id),
    [1, 10, 11],
  );
});

it('gives its command slot back when a tab cannot be shown', async (t) => {
  const f = fixture(click());
  let now = 1000;
  t.mock.method(Date, 'now', () => (now += 5000));
  f.state.page = { url: 'https://www.google.com/sorry/index', title: '' };
  f.deps.showTab = () => {
    throw new Error('Object has been destroyed');
  };
  await validateNative(f.deps);
  assert.equal((await f.done).status, 'failed');
  balanced(f);
});

/** Loads sent to the run's tab. */
const loads = (f: ReturnType<typeof fixture>) => f.calls.filter(([op]) => op === 'load').length;
const visit = [{ action: 'navigate', url: 'https://shop.test/' }];

it('a page that never finishes loading ends the step, and gives a person the browser meanwhile', async (t) => {
  const f = fixture(visit);
  f.state.load = () => new Promise(() => {});
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  await validateNative(f.deps);
  await elapse(t, f, 1000, 7);
  assert.equal(loads(f), 1);
  assert.ok(!f.events.some((e) => e.type === 'finished'), 'a slow page still has time');
  assert.ok(f.calls.filter(([op]) => op === 'end').length >= 2, 'the slot was kept while the page loaded');
  await elapse(t, f, 1000);
  assert.equal((await f.done).status, 'outcome-unknown');
});

it('never loads a page again once a person could have the browser', async (t) => {
  const f = fixture(visit);
  let refuse!: (error: Error) => void;
  f.state.load = () => new Promise((_, reject) => (refuse = reject));
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  await validateNative(f.deps);
  await elapse(t, f, 1000, 7);
  f.state.human = true;
  refuse(Error('ERR_CONNECTION_RESET'));
  await elapse(t, f, 1000);
  assert.notEqual((await f.done).status, 'succeeded');
  assert.equal(loads(f), 1);
});

it('a slow page that arrives is a passed step', async (t) => {
  const f = fixture(visit);
  let arrive!: () => void;
  f.state.load = () => new Promise((resolve) => (arrive = resolve));
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  await validateNative(f.deps);
  await elapse(t, f, 1000, 12);
  arrive();
  await elapse(t, f, 1000);
  assert.equal((await f.done).status, 'succeeded');
});

for (const [when, ticks] of [
  ['later', 2],
  ['at once', 0],
] as const)
  it(`never takes the page a person opened ${when}, after taking control, for the step’s own`, async (t) => {
    const f = fixture(visit);
    let arrive!: () => void;
    f.state.load = () => new Promise((resolve) => (arrive = resolve));
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
    await validateNative(f.deps);
    await elapse(t, f, 1000, 7);
    f.state.human = true;
    if (ticks) await elapse(t, f, 100, ticks);
    arrive();
    await elapse(t, f, 1000);
    const end = await f.done;
    assert.deepEqual(
      [end.status, end.error],
      ['outcome-unknown', 'Step 1 may have gone through: you took control while its page was loading.'],
    );
  });
