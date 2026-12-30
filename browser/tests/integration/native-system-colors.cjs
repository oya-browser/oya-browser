/**
 * System colours on the patched engine: a session with a platform reports the colours real Chrome
 * has there (engine/system-colors.json), in computed style, on a canvas and, for the listed
 * colours, in a worker's OffscreenCanvas, and a session without one keeps the host's. Runs inside native-platform's
 * lifecycle, only when native-system-colors.mjs asks for it: the pinned engine must carry
 * engine/patches/native-session-system-colors.patch first.
 */
const assert = require('node:assert/strict');
const table = require('../../engine/system-colors.json');
const enabled = process.env.OYA_CHECK_NATIVE_SYSTEM_COLORS === '1';
const names = [...new Set(Object.values(table).flatMap((schemes) => Object.values(schemes).flatMap(Object.keys)))];
/** Runs in the page: computed style per scheme, one canvas pixel per colour, and the same pixel from a worker. */
const READ = `(async () => {
  const names = ${JSON.stringify(names)};
  const out = { light: {}, dark: {}, canvas: {} };
  for (const scheme of ['light', 'dark']) {
    const box = document.createElement('div');
    box.style.colorScheme = scheme;
    document.body.append(box);
    for (const name of names) { box.style.backgroundColor = ''; box.style.backgroundColor = name; out[scheme][name] = getComputedStyle(box).backgroundColor; }
    box.remove();
  }
  const pixel = 'const pixel = (ctx, name) => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = name; ctx.fillRect(0, 0, 1, 1); return [...ctx.getImageData(0, 0, 1, 1).data]; };';
  const page = new Function('names', pixel + 'const ctx = document.createElement("canvas").getContext("2d"); return Object.fromEntries(names.map((n) => [n, pixel(ctx, n)]));');
  out.canvas = page(names);
  const source = pixel + 'onmessage = (e) => { const ctx = new OffscreenCanvas(1, 1).getContext("2d"); postMessage(Object.fromEntries(e.data.map((n) => [n, pixel(ctx, n)]))); };';
  const worker = new Worker(URL.createObjectURL(new Blob([source])));
  out.worker = await new Promise((resolve) => { worker.onmessage = (e) => resolve(e.data); worker.postMessage(names); });
  worker.terminate();
  return out;
})()`;
/** What a window reports; null when the suite was not asked for. */
const read = (window) => (enabled ? window.webContents.executeJavaScript(READ) : null);
/** `rgb(r, g, b)` as the opaque pixel a canvas paints; a translucent colour has no exact pixel to compare. */
const opaque = (css) => (css.startsWith('rgb(') ? [...css.match(/\d+/g).map(Number), 255] : null);
/** A configured session differs from the host only in the listed colours, and every surface agrees. */
function check(host, actual, platform) {
  if (!enabled) return;
  for (const scheme of ['light', 'dark'])
    assert.deepEqual(
      actual[scheme],
      { ...host[scheme], ...table[platform][scheme] },
      `${platform} ${scheme} computed style`,
    );
  // Only a listed colour is unified: an unlisted one still takes the engine's own page and worker paths.
  for (const name of Object.keys(table[platform].light))
    assert.deepEqual(actual.worker[name], actual.canvas[name], `${platform} worker OffscreenCanvas ${name}`);
  for (const [name, css] of Object.entries(actual.light))
    if (opaque(css)) assert.deepEqual(actual.canvas[name], opaque(css), `${platform} canvas ${name}`);
}
module.exports = { enabled, read, check };
