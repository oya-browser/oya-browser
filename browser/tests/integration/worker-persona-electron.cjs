/**
 * Worker persona on stock Electron (the desktop app): a page answered with its persona while the
 * workers it started answered with the real machine, which deviceandbrowserinfo.com reports as
 * hasInconsistentWorkerValues. Stock Electron has no hook for dedicated or shared workers, so the
 * page source covers the ones built from a blob: URL (anonymity/worker-cover.js) and the service
 * worker takes the same source through its preload. Each must read as its page from its first
 * statement, and a page whose policy refuses blob workers must fail exactly as it does uncovered.
 */
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const { app, BrowserWindow, session, protocol } = require('electron');
const { StockSwPreload } = require('../../src/main/tabs/sw-preload.ts');
const { buildInjectionScript, buildWorkerScript } = require('../../anonymity/inject.js');
const { generateProfile } = require('../../anonymity/fingerprint.js');

app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'oya-worker-persona-')));
app.on('window-all-closed', () => {});
/** How long the whole run may take. */
const TIMEOUT_MS = 60_000;
/** How long one worker gets to answer. */
const WORKER_MS = 5000;
/** How often a page is asked whether it has finished. */
const POLL_MS = 100;
const deadline = setTimeout(() => {
  console.error('Worker persona test timed out');
  app.exit(1);
}, TIMEOUT_MS);
/** What Chrome's own navigator.userAgentData says; stock Electron says only Chromium. */
const CHROME = [
  { brand: 'Chromium', version: '152' },
  { brand: 'Not?A_Brand', version: '24' },
  { brand: 'Google Chrome', version: '152' },
];
const META = { brands: CHROME, fullVersionList: CHROME, platform: 'Windows', mobile: false, fullVersion: '152.0.0.0' };
/** A Windows persona, so no value can match this machine by luck. */
const DRAWN = { ...generateProfile({ seed: 'worker-persona', platform: 'Win32' }), timezone: 'Pacific/Auckland' };
/** The list the sources are given, as Protection gives it: this machine's when it leads with the persona's language (spokenLanguages). */
const spoken = (system, persona) => (system[0] === persona[0] ? system : persona);
const LANGUAGES = spoken(app.getPreferredSystemLanguages(), DRAWN.navigator.languages);
const PROFILE = { ...DRAWN, navigator: { ...DRAWN.navigator, languages: LANGUAGES } };
const WORKER = buildWorkerScript(PROFILE, { userAgentMetadata: META, noPermissionPrompt: true, coverWorkers: true });
const PAGE = buildInjectionScript(PROFILE, { userAgentMetadata: META, workerSource: WORKER });

/** What a detector samples, written so a page and every kind of worker can run it as their first statements. */
const SAMPLE = `const sample = {
  memory: navigator.deviceMemory,
  cores: navigator.hardwareConcurrency,
  languages: navigator.languages.join(','),
  zone: new Intl.DateTimeFormat().resolvedOptions().timeZone,
  brands: navigator.userAgentData.brands.map((b) => b.brand).join(','),
  gpu: (() => {
    try {
      const gl = (typeof document === 'object' ? document.createElement('canvas') : new OffscreenCanvas(1, 1)).getContext('webgl');
      return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL);
    } catch { return 'none'; }
  })(),
};`;

/** The page: each kind of blob worker, its URL revoked at once as careful pages do, then the service worker. */
const page = (covered) => `<!doctype html><script>${covered ? PAGE : ''}</script><script>
${SAMPLE}
const S = ${JSON.stringify(SAMPLE)};
const ask = (code, options, shared) => new Promise((resolve) => {
  const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
  setTimeout(() => resolve('timeout'), ${WORKER_MS});
  try {
    const address = typeof wrapUrl === 'function' ? wrapUrl(url) : url;
    const worker = shared ? new SharedWorker(address) : new Worker(address, options);
    (shared ? worker.port : worker).onmessage = (e) => resolve(e.data);
    worker.onerror = () => resolve('error event');
  } catch (e) { resolve('threw ' + e.name); }
  URL.revokeObjectURL(url);
});
const serviceWorker = () => navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready).then((reg) =>
  new Promise((resolve) => { navigator.serviceWorker.onmessage = (e) => resolve(e.data); reg.active.postMessage('go'); }));
(async () => {
  if (location.pathname === '/tt') {
    const policy = trustedTypes.createPolicy('p', { createScriptURL: (s) => s });
    window.wrapUrl = (url) => policy.createScriptURL(url);
  }
  const out = { page: sample, shape: Function.prototype.toString.call(Worker) + (Worker.prototype.constructor === Worker) };
  out.classic = await ask("'use strict';" + S + 'postMessage(sample)');
  out.module = await ask(S + 'postMessage(sample)', { type: 'module' });
  out.shared = await ask(S + 'onconnect = (e) => e.ports[0].postMessage(sample)', undefined, true);
  const inner = JSON.stringify(S + 'postMessage(sample)');
  out.nested = await ask(S + 'new Worker(URL.createObjectURL(new Blob([' + inner + ']))).onmessage = (e) => postMessage(e.data);');
  if (location.pathname === '/') out.service = await serviceWorker();
  document.title = JSON.stringify(out);
})().catch((e) => { document.title = JSON.stringify({ fatal: e.message }); });
</script>`;
const SW = `${SAMPLE}\nself.onmessage = (e) => e.source.postMessage(sample);`;
/** Pages whose policy refuses blob workers, or accepts only trusted script URLs. */
const POLICIES = { '/csp': "worker-src 'self'", '/tt': "require-trusted-types-for 'script'; trusted-types p" };

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, allowServiceWorkers: true, supportFetchAPI: true } },
]);

/** Serve the page, covered unless asked raw, and the service worker. */
function serve(request) {
  const url = new URL(request.url);
  if (url.pathname === '/sw.js') return new Response(SW, { headers: { 'content-type': 'text/javascript' } });
  const headers = { 'content-type': 'text/html' };
  if (POLICIES[url.pathname]) headers['content-security-policy'] = POLICIES[url.pathname];
  return new Response(page(!url.searchParams.has('raw')), { headers });
}

/** Load one page and read what it and its workers reported. */
async function report(address) {
  const win = new BrowserWindow({ show: false });
  await win.loadURL(address);
  for (let i = 0; i < TIMEOUT_MS / POLL_MS; i++) {
    const title = win.webContents.getTitle();
    if (title.startsWith('{')) return (win.destroy(), JSON.parse(title));
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
  throw new Error(`${address} never reported`);
}

/** What `who` reported. A shared or service worker's native language list is shorter than its page's; the worker source corrects it. */
const comparable = (out, who) => out[who];

/** Every worker of a covered page must read as its page, which reads as the persona. */
function assertCovered(out, kinds) {
  assert.equal(out.page.memory, PROFILE.navigator.deviceMemory, 'the page reads as the persona');
  assert.match(out.page.brands, /Google Chrome/);
  for (const kind of kinds)
    assert.deepEqual(comparable(out, kind), comparable(out, 'page', kind), `the ${kind} worker reads as its page`);
  assert.equal(out.shape, 'function Worker() { [native code] }true', 'the Worker constructor reads as native');
}

/** The run: a plain page, then the two policies, each compared with the same page uncovered. */
async function run() {
  protocol.handle('app', serve);
  new StockSwPreload(() => path.join(app.getPath('userData'), 'oya-sw-preload')).install(
    session.defaultSession,
    WORKER,
  );
  assertCovered(await report('app://x/'), ['classic', 'module', 'shared', 'nested', 'service']);
  const refused = await report('app://csp/csp');
  const refusedRaw = await report('app://csp/csp?raw');
  for (const kind of ['classic', 'module', 'shared'])
    assert.equal(refused[kind], refusedRaw[kind], `${kind}: same refusal`);
  // A trusted script URL is not a string, so those workers start uncovered: what matters is that they start.
  const trusted = await report('app://tt/tt');
  for (const kind of ['classic', 'module', 'shared'])
    assert.equal(typeof trusted[kind], 'object', `${kind}: still starts`);
}

app
  .whenReady()
  .then(run)
  .then(
    () => {
      clearTimeout(deadline);
      console.log('worker persona: ok');
      app.exit(0);
    },
    (error) => {
      console.error(error);
      app.exit(1);
    },
  );
