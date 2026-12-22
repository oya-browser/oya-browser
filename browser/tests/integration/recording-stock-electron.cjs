/**
 * Desktop recording on stock Electron: a page with embedded frames records the person's own
 * steps and nothing else. A frame nobody touched (cross-site, or empty) adds no step; acting
 * inside a frame adds one warning, where it happened. npm run test:recording-stock.
 *
 * The frame acted in is same-site: a test's synthetic input only reaches the page's own process.
 * Stock Electron names no frame's owner, same-site or not, so it takes the same path.
 */
const { app, BrowserWindow, BrowserView, ipcMain, webContents } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createServer } = require('node:http');
const { NativeRecordingChannel } = require('../../src/main/recording/native-channel.ts');
const { recordingPreferences } = require('../../src/main/recording/preload.ts');
const { useFramePages, useStockWorld } = require('../../src/main/native/index.ts');
const { STOCK_PERSONA } = require('../../src/shared/stock-persona.ts');
const root = path.resolve(__dirname, '../..');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'oya-recording-stock-'));
app.setPath('userData', profile);
app.commandLine.appendSwitch('disable-gpu');
// Keep rendering with the screen locked or asleep: an unrendered page takes no real clicks.
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.once('quit', () => fs.rmSync(profile, { recursive: true, force: true }));
const analyzer = fs
  .readFileSync(path.join(root, 'scripts/analyzer.js'), 'utf8')
  .replace('__OYA_ATTR__', 'data-test-recorder')
  .replace('__OYA_RECORD__', 'false');
/** The frame's own page: one button filling it. */
const INNER = '<!doctype html><title>Embedded</title><button id="inside" style="width:180px;height:60px">Pay</button>';
/** The page: a button, a frame to act in, a cross-site one nobody touches, an empty one, a button. */
const outer = (frameOrigin) => `<!doctype html><title>Checkout</title><style>*{margin:0}body>*{display:block}</style>
  <button id="before" style="width:200px;height:50px">Before</button>
  <iframe id="pay" src="/inner" style="width:200px;height:80px;border:0"></iframe>
  <iframe id="ads" src="${frameOrigin}/inner" style="width:200px;height:80px;border:0"></iframe>
  <iframe id="empty" style="width:200px;height:20px;border:0"></iframe>
  <button id="after" style="width:200px;height:50px">After</button>`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** A real click at a point of the tab; the browser routes it to whichever frame is there. */
async function clickAt(contents, x, y) {
  await contents.capturePage();
  contents.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: 1 });
  contents.sendInputEvent({ type: 'mouseUp', x, y, button: 'left', clickCount: 1 });
  await sleep(400);
}
/** A real click on an element of the page itself. */
async function click(contents, id) {
  const point = await middle(contents, id);
  await clickAt(contents, point.x, point.y);
}
/** The middle of an element of the page. */
function middle(contents, id) {
  return contents.executeJavaScript(`(() => { const r = document.getElementById(${JSON.stringify(id)}).getBoundingClientRect();
    return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; })()`);
}
/** Serves the page on one origin and the untouched frame from another host name, so it is cross-site. */
function serve() {
  const server = createServer((req, res) => {
    res.setHeader('Content-Type', 'text/html');
    res.end(req.url === '/inner' ? INNER : outer(`http://localhost:${server.address().port}`));
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}
/** A tab built with the app's own recording preferences for stock Electron. */
function openTab() {
  const win = new BrowserWindow({ show: true, width: 520, height: 520 });
  const view = new BrowserView({ webPreferences: { ...recordingPreferences(root, true), partition: 'stock-rec' } });
  win.setBrowserView(view);
  view.setBounds({ x: 0, y: 0, width: 500, height: 480 });
  app.focus({ steal: true });
  win.focus();
  return view.webContents;
}
/** The recording keeps one step per id, as Recorder.pushRecordedStep does. */
function collector() {
  const steps = [];
  const seen = new Set();
  const receive = (out) => {
    for (const step of out.steps || []) if (!step.id || !seen.has(step.id)) (seen.add(step.id), steps.push(step));
  };
  return { steps, receive };
}
(async () => {
  await app.whenReady();
  setTimeout(() => (console.error('Stock recording test timed out'), app.exit(1)), 60000).unref();
  ipcMain.on(STOCK_PERSONA.CHANNEL, (event) => (event.returnValue = ''));
  useStockWorld(ipcMain);
  useFramePages((frame) => webContents.fromFrame(frame) ?? undefined);
  const server = await serve();
  const contents = openTab();
  await contents.loadURL(`http://127.0.0.1:${server.address().port}/`);
  assert.equal(contents.mainFrame.framesInSubtree.length, 4, 'the page and its three frames are loaded');
  const { steps, receive } = collector();
  const channel = new NativeRecordingChannel(contents, analyzer, receive);
  await channel.start();
  await channel.drain();
  assert.deepEqual(steps, [], 'frames nobody acted in add no step when recording starts');
  contents.focus();
  await click(contents, 'before');
  await click(contents, 'pay');
  await channel.drain();
  await click(contents, 'pay');
  await click(contents, 'after');
  await channel.drain(true);
  await channel.stop();
  steps.sort((a, b) => (a.t ?? 0) - (b.t ?? 0));
  assert.deepEqual(
    steps.map((step) => step.action),
    ['click', 'unsupported_frame', 'click'],
    'acting inside a frame, twice, adds one warning, between the steps around it',
  );
  assert.match(steps[1].captureIssue, /inside an embedded frame/);
  assert.deepEqual([steps[0].el.domId, steps[2].el.domId], ['before', 'after']);
  assert.equal(contents.listenerCount('ipc-message'), 0, 'recording admission ends with the recording');
  console.log('Stock Electron recording passed');
  server.close();
  app.exit(0);
})().catch((error) => {
  console.error(error);
  app.exit(1);
});
