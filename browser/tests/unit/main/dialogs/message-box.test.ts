/** The app's own questions on the themed sheet: same answers as the system alert, and never answered by accident. */
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { boxView, themedMessageBox } from '../../../../src/main/dialogs/index.ts';
import { NATIVE_DIALOG } from '../../../../src/shared/native-dialog.ts';

const TAKEOVER = { message: 'Switch?', detail: 'Why', buttons: ['Keep', 'Human Mode'], defaultId: 0, cancelId: 0 };
/** Lets queued promise callbacks run, so the next sheet has been created. */
const settled = () => new Promise((resolve) => setImmediate(resolve));

/** A sheet window that records what main did to it and lets a test speak as its page. */
function fixture(failLoad = false) {
  const windows: any[] = [];
  /** One fake native sheet. */
  class Window extends EventEmitter {
    /** The sheet's private IPC, and the frame its messages must come from. */
    webContents = Object.assign(new EventEmitter(), {
      ipc: Object.assign(new EventEmitter(), { handle: (_name: string, read: () => unknown) => (this.read = read) }),
      mainFrame: {},
      setWindowOpenHandler() {},
    });
    /** The READ handler main registered. */
    read: any;
    /** Whether main destroyed it. */
    destroyed = false;
    /** The size main fitted it to. */
    size: number[] = [];
    /** What main created it with. */
    options: any;
    /** Records creation. */
    constructor(options: any) {
      super();
      this.options = options;
      windows.push(this);
    }
    /** Loading succeeds or fails as the test asks. */
    loadFile = () => (failLoad ? Promise.reject(Error('missing')) : Promise.resolve());
    /** Reports destruction. */
    isDestroyed = () => this.destroyed;
    /** Destroys, as Electron does, with a closed event. */
    destroy() {
      this.destroyed = true;
      this.emit('closed');
    }
    /** Records the fitted size. */
    setContentSize = (...size: number[]) => (this.size = size);
    /** Showing and focusing need no behaviour here. */
    show() {}
    /** See show. */
    focus() {}
    /** Speaks as the sheet's own page. */
    say(channel: string, ...args: unknown[]) {
      this.webContents.ipc.emit(channel, { senderFrame: this.webContents.mainFrame }, ...args);
    }
  }
  const session = {
    webRequest: { onBeforeRequest() {} },
    setPermissionRequestHandler() {},
    setPermissionCheckHandler() {},
  };
  const native = mock.fn(async () => ({ response: 1, checkboxChecked: false }));
  const deps: any = { electron: { BrowserWindow: Window, session: { fromPartition: () => session } }, appDir: '/app' };
  return { ask: themedMessageBox(deps, native as any), native, windows };
}

/** Shows the sheet and waits out the moment in which it ignores answers. */
function shown(window: any, height?: number) {
  window.say(NATIVE_DIALOG.READY, height);
  mock.timers.tick(NATIVE_DIALOG.ARM_MS);
}

test('the sheet shows the question as asked, with the default as its primary choice', () => {
  const view = boxView(
    { ...TAKEOVER, defaultId: 1, type: 'warning', checkboxLabel: 'Also', checkboxChecked: true },
    false,
  );
  assert.deepEqual([view.title, view.message, view.dark], ['Switch?', 'Why', false]);
  assert.deepEqual(view.box, {
    buttons: ['Keep', 'Human Mode'],
    primary: 1,
    focus: 1,
    cancel: 0,
    kind: 'warning',
    checkbox: 'Also',
    checked: true,
  });
});

test('a question with no buttons gets OK, and its way out is a button that says Cancel when none is named', () => {
  assert.deepEqual(boxView({ message: 'Done' }, true).box?.buttons, ['OK']);
  assert.equal(boxView({ message: 'Sure?', buttons: ['Connect', 'Cancel'] }, true).box?.cancel, 1);
  assert.equal(boxView({ message: 'Sure?', buttons: ['A', 'B'], defaultId: 9 }, true).box?.focus, 0);
});

/** Which choice is lime and which is focused, for a question asked with these buttons and ids. */
const marks = (buttons: string[], defaultId: number, cancelId: number) => {
  const box = boxView({ message: 'Sure?', buttons, defaultId, cancelId }, true).box;
  return [box?.primary, box?.focus];
};

test('of two choices the one that goes ahead is lime, while Enter stays on the default the asker named', () => {
  assert.deepEqual(marks(['Block', 'Allow'], 0, 0), [1, 0]);
  assert.deepEqual(marks(['Open Settings', 'Not now'], 0, 1), [0, 0]);
});

test('one choice, or three and more, keep the lime on the default', () => {
  assert.deepEqual(marks(['OK'], 0, 0), [0, 0]);
  assert.deepEqual(marks(['Done', 'Copy ID', 'Contact support'], 0, 0), [0, 0]);
  assert.deepEqual(marks(['Cancel', 'Ada', 'Grace'], 2, 0), [2, 2]);
});

test('a choice answers with its place in the list and the tick box, and the sheet is fitted to its text', async () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    const f = fixture();
    const answer = f.ask({ isDestroyed: () => false } as any, TAKEOVER);
    await settled();
    shown(f.windows[0], 9999);
    assert.deepEqual(f.windows[0].size, [NATIVE_DIALOG.WIDTH, NATIVE_DIALOG.MAX_HEIGHT]);
    const { primary, focus } = f.windows[0].read({ senderFrame: f.windows[0].webContents.mainFrame }).box;
    assert.deepEqual([primary, focus], [1, 0]);
    f.windows[0].say(NATIVE_DIALOG.ANSWER, 1, true);
    assert.deepEqual(await answer, { response: 1, checkboxChecked: true });
    assert.equal(f.native.mock.callCount(), 0);
  } finally {
    mock.timers.reset();
  }
});

test('an answer that is not a real choice, or comes from another frame, decides nothing', async () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    const f = fixture();
    const answer = f.ask(TAKEOVER);
    await settled();
    const window = f.windows[0];
    shown(window);
    for (const bad of [
      [2, false],
      [-1, false],
      [1.5, false],
      ['1', false],
      [1, 'yes'],
      [true, ''],
    ]) {
      window.say(NATIVE_DIALOG.ANSWER, ...bad);
    }
    window.webContents.ipc.emit(NATIVE_DIALOG.ANSWER, { senderFrame: {} }, 1, false);
    assert.equal(window.destroyed, false);
    window.say(NATIVE_DIALOG.ANSWER, 0, false);
    assert.deepEqual(await answer, { response: 0, checkboxChecked: false });
  } finally {
    mock.timers.reset();
  }
});

test('an answer in the first moment after the sheet appears is ignored, so a held key cannot take control', async () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    const f = fixture();
    const answer = f.ask({ ...TAKEOVER, defaultId: 1 });
    await settled();
    f.windows[0].say(NATIVE_DIALOG.READY);
    f.windows[0].say(NATIVE_DIALOG.ANSWER, 1, false);
    assert.equal(f.windows[0].destroyed, false);
    mock.timers.tick(NATIVE_DIALOG.ARM_MS);
    f.windows[0].say(NATIVE_DIALOG.ANSWER, 1, false);
    assert.equal((await answer).response, 1);
  } finally {
    mock.timers.reset();
  }
});

test('closing the sheet answers the way out', async () => {
  const f = fixture();
  const answer = f.ask({ ...TAKEOVER, cancelId: 0, defaultId: 1, checkboxChecked: true });
  await settled();
  f.windows[0].say(NATIVE_DIALOG.READY);
  f.windows[0].emit('closed');
  assert.deepEqual(await answer, { response: 0, checkboxChecked: true });
  assert.equal(f.native.mock.callCount(), 0);
});

test('a sheet that cannot be shown falls back to the system alert, once, with the same question', async () => {
  const f = fixture(true);
  const parent = { isDestroyed: () => false };
  assert.deepEqual(await f.ask(parent as any, TAKEOVER), { response: 1, checkboxChecked: false });
  assert.equal(f.native.mock.callCount(), 1);
  assert.deepEqual(f.native.mock.calls[0].arguments, [parent, TAKEOVER]);
});

test('a withdrawn question closes its sheet and answers the way out, before or after it opens', async () => {
  const f = fixture();
  const controller = new AbortController();
  const answer = f.ask({ ...TAKEOVER, defaultId: 1, signal: controller.signal });
  await settled();
  controller.abort();
  assert.equal((await answer).response, 0);
  assert.equal(f.windows[0].destroyed, true);
  assert.equal((await f.ask({ ...TAKEOVER, signal: controller.signal })).response, 0);
  assert.equal(f.windows.length, 1);
});

test('questions for one window are shown one after another, and a closed window is no parent', async () => {
  const f = fixture();
  const parent = { isDestroyed: () => false };
  const first = f.ask(parent as any, TAKEOVER);
  const second = f.ask(parent as any, TAKEOVER);
  await settled();
  assert.equal(f.windows.length, 1);
  assert.equal(f.windows[0].options.parent, parent);
  f.windows[0].emit('closed');
  await first;
  await settled();
  assert.equal(f.windows.length, 2);
  f.windows[1].emit('closed');
  await second;
  void f.ask({ isDestroyed: () => true } as any, TAKEOVER);
  await settled();
  assert.equal(f.windows[2].options.parent, undefined);
  assert.equal(f.windows[2].options.modal, false);
});

test('a question withdrawn while it waits its turn is answered at once, and a sheet that cannot be made asks the system alert', async () => {
  const f = fixture();
  const controller = new AbortController();
  const first = f.ask(TAKEOVER);
  const waiting = f.ask({ ...TAKEOVER, signal: controller.signal });
  await settled();
  controller.abort();
  assert.equal((await waiting).response, 0);
  assert.equal(f.windows.length, 1);
  f.windows[0].emit('closed');
  await first;
  const broken = themedMessageBox({ electron: {}, appDir: '/app' } as any, f.native as any);
  assert.equal((await broken(TAKEOVER)).response, 1);
  assert.equal((await broken(TAKEOVER)).response, 1);
  assert.equal(f.native.mock.callCount(), 2);
});

test('a question with no window to sit on stays above the others', async () => {
  const f = fixture();
  void f.ask(TAKEOVER);
  await settled();
  assert.equal(f.windows[0].options.alwaysOnTop, true);
});

test('a web page alert, which names no real default, still gets a focused answer, and its long text is body text', () => {
  const alert = boxView({ message: 'x'.repeat(8000), buttons: ['OK'], defaultId: -1, cancelId: -1 }, true);
  assert.deepEqual([alert.box?.focus, alert.box?.cancel], [0, 0]);
  assert.deepEqual([alert.title, alert.message.length], ['', 8000]);
  assert.equal(boxView({ message: 'Leave?', detail: 'Unsaved.' }, true).title, 'Leave?');
});
