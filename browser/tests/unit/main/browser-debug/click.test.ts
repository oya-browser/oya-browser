/** Check macOS click admission and dispatch against two real shell scopes with fake native views. */
import { it, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from '../../support/browser-windows.ts';
import {
  browserDiagnostic,
  debugMouseTarget,
  debugRegistry,
  useNativeMouse,
} from '../../../../src/main/browser-debug/index.ts';
import { inLane } from '../../../../src/main/control/agent-tab.ts';
import type { NativePage } from '../../../../src/main/native/index.ts';

/** Give both shells a shield while the second shell is selected. */
async function windowsWithShields(t: TestContext) {
  const { root, primary } = setup(t);
  primary.tabs.createTab('https://first.test/');
  await root.windows.newWindow();
  root.windows.current.tabs.createTab('https://second.test/');
  root.control.snapshot = () => ({ interactive: false, owner: 'agent' });
  root.shield.controlChanged(root.control.snapshot());
  assert.notEqual(root.shield.view, primary.shield.view);
  return { root, primary };
}

/** Bind the native lookup to the first window without changing application selection. */
async function nativeViews(t: TestContext) {
  const { root, primary } = await windowsWithShields(t);
  const win = primary.shell.window,
    page = primary.tabs.getShownView();
  const cover = new root.electron.BrowserView();
  const bounds = { x: 0, y: 5, width: 880, height: 600 };
  for (const layer of [page, primary.shield.view, cover]) layer.setBounds(bounds);
  win.getContentSize = () => [1280, 800];
  const BrowserWindow = { fromWebContents: (contents) => (contents === page.webContents ? win : null) };
  const deps = { windows: root.windows, electron: { ...root.electron, BrowserWindow } };
  useNativeMouse((target) => debugMouseTarget(deps, target), '/no/addon');
  return { win, page, cover };
}

/** Simulate the renderer acknowledging a stationary target and record all preparation. */
function renderer(t: TestContext, page: NativePage) {
  const registry = debugRegistry(page);
  const document = { ref: 'owned' };
  t.mock.method(registry, 'document', async () => document);
  t.mock.method(registry, 'target', () => ({ document, local: 1 }));
  return t.mock.method(registry, 'run', async (_doc, kind) => (kind === 'point' ? { x: 10, y: 20 } : true));
}

/** Exercise the public click result on all test platforms without touching a real desktop. */
async function fixture(t: TestContext) {
  const { win, page, cover } = await nativeViews(t);
  const platform = process.platform;
  t.after(() => Object.defineProperty(process, 'platform', { value: platform, configurable: true }));
  Object.defineProperty(process, 'platform', { value: 'darwin', configurable: true });
  const events: string[] = [];
  page.webContents.sendInputEvent = (event) => events.push(event.type);
  const driver = { deps: { getActiveView: () => page } };
  const click = () =>
    inLane('mcp-click', () => browserDiagnostic(driver as never, page, { kind: 'click', element: 1 }));
  return { win, cover, page, events, click, run: renderer(t, page) };
}

it('refuses a mixed stack before preparation, then delivers one fresh click to the first shell under its own shield', async (t) => {
  const { win, cover, events, click, run } = await fixture(t);
  win.addBrowserView(cover);
  const refused = await click();
  assert.equal(refused.outcome, 'native_input_unavailable', refused.text);
  assert.deepEqual(refused.data, { code: 'native_input_unavailable', reason: 'native_occlusion', dispatched: [] });
  assert.deepEqual(
    run.mock.calls.map(({ arguments: args }) => args[1]),
    ['metadata'],
  );
  assert.deepEqual(events, []);
  win.removeBrowserView(cover);
  const result = await click();
  assert.equal(result.outcome, 'completed', result.text);
  assert.deepEqual(events, ['mouseMove', 'mouseDown', 'mouseUp']);
});

it('reports just the movement and releases the pointer when another view appears before button down', async (t) => {
  const { win, cover, page, events, click, run } = await fixture(t);
  page.webContents.sendInputEvent = (event) => {
    events.push(event.type);
    if (event.type === 'mouseMove') win.addBrowserView(cover);
  };
  const result = await click();
  assert.equal(result.outcome, 'partial_input', result.text);
  assert.deepEqual(result.data, { dispatched: ['mousemove'] });
  assert.match(result.text, /now obstructs/);
  assert.deepEqual(events, ['mouseMove']);
  assert.equal(run.mock.calls.at(-1).arguments[1], 'release_pointer');
});
