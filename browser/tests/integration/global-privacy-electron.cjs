/** Verify the saved choice against the native navigator and both document and fetch headers in Oya. */
const assert = require('node:assert/strict');
const { createServer } = require('node:https');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { X509Certificate } = require('node:crypto');
const { setTimeout: pause } = require('node:timers/promises');
const electron = require('electron');
const { app, BrowserWindow } = electron;
const { ConfigStore } = require('../../src/main/app/config-store.ts');
const { applyTelemetryFlags } = require('../../src/anonymity/telemetry.ts');
const { applyDNSLeakPrevention } = require('../../src/anonymity/proxy.ts');
const { launchPrivacy } = require('../../src/main/app/global-privacy.ts');
const { ShellPageHandlers } = require('../../src/main/ipc/shell.ts');
const { ShellIpc } = require('../../src/main/ipc/handle.ts');
const profile = process.env.OYA_PRIVACY_PROFILE;
const stage = process.env.OYA_PRIVACY_STAGE;
if (!profile || !stage) throw Error('Run global-privacy.mjs');
app.setPath('userData', profile);
app.dock.hide();
applyTelemetryFlags(app, false, Boolean(electron.components));
applyDNSLeakPrevention(app);
const config = new ConfigStore({ dir: () => profile, env: {} });
const privacyAtLaunch = launchPrivacy(config, app.commandLine, false);
const enabled = stage === 'enabled';
const expected = enabled ? '1' : undefined;
const deadline = setTimeout(() => app.exit(1), 20000);

/** Pin only this test's one-time loopback certificate in an isolated in-memory session. */
function trustLocal(contents, cert) {
  const fingerprint = new X509Certificate(cert).fingerprint256;
  contents.session.setCertificateVerifyProc((request, done) => {
    const match =
      request.hostname === '127.0.0.1' && new X509Certificate(request.certificate.data).fingerprint256 === fingerprint;
    done(match ? 0 : -3);
  });
}

/** Read page state with native webContents, independently of the main process request observation. */
async function checkNetwork() {
  const cert = readFileSync(join(profile, 'test.crt'));
  const key = readFileSync(join(profile, 'test.key'));
  const headers = new Map();
  const server = createServer({ cert, key }, (req, res) => {
    headers.set(req.url, req.headers['sec-gpc']);
    res.setHeader('Content-Type', 'text/html');
    res.end('<!doctype html><title>Local opt-out test</title>');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const page = new BrowserWindow({
    show: false,
    webPreferences: { partition: 'privacy-test', sandbox: true, contextIsolation: true },
  });
  try {
    trustLocal(page.webContents, cert);
    await page.loadURL('https://127.0.0.1:' + server.address().port + '/');
    const observation = await page.webContents.executeJavaScript(
      "fetch('/verify').then(()=>[window.isSecureContext,typeof navigator.globalPrivacyControl,navigator.globalPrivacyControl===true])",
    );
    assert.deepEqual(observation, [true, enabled ? 'boolean' : 'undefined', enabled]);
    for (const url of ['/', '/verify']) {
      assert.ok(headers.has(url));
      assert.equal(headers.get(url), expected);
    }
  } finally {
    page.destroy();
    server.close();
  }
}

/** Use the shell's own guard and persistence path, keeping page windows out of the UI bridge. */
function createSettings() {
  const preload = join(__dirname, 'global-privacy-preload.cjs');
  const window = new BrowserWindow({ show: false, webPreferences: { preload, contextIsolation: true, sandbox: true } });
  const shell = { window, send: (channel, value) => window.webContents.send(channel, value) };
  const windows = {
    each: (notify) => notify({ shell }),
    fromContents: (sender) => (sender === window.webContents ? { shell } : undefined),
  };
  const deps = { shell, windows, config, electron, privacyAtLaunch };
  const handlers = new ShellPageHandlers(deps).handlers;
  new ShellIpc(deps).register({
    'get-ui-preferences': handlers['get-ui-preferences'],
    'save-ui-preferences': handlers['save-ui-preferences'],
  });
  return window;
}

/** Wait for async preference reads and writes, failing if the control never reaches the expected state. */
async function until(contents, expression) {
  for (let i = 0; i < 150; i++) {
    if (await contents.executeJavaScript(expression)) return;
    await pause(20);
  }
  throw Error('Settings did not reach ' + expression);
}

/** Exercise both choices through the production row. The active browser stays unchanged until restart. */
async function checkSettings() {
  const settings = createSettings();
  await settings.loadFile(join(profile, 'index.html'));
  const contents = settings.webContents;
  const control = "document.querySelector('#global-privacy-control')";
  const status = "document.querySelector('#privacy-status').textContent";
  if (stage === 'restricted') {
    await until(contents, "document.querySelector('#profile-name') !== null");
    assert.equal(await contents.executeJavaScript(control), null);
    assert.equal(config.privacyAtStartup(), true);
    return;
  }
  await until(contents, control + "?.value === '" + (enabled ? 'send' : 'default') + "'");
  assert.equal(await contents.executeJavaScript(status), '');
  if (stage !== 'reverted') {
    const choice = enabled ? 'default' : 'send';
    await contents.executeJavaScript(
      '(()=>{const select=' +
        control +
        "; select.focus(); select.value='" +
        choice +
        "'; select.dispatchEvent(new Event('change',{bubbles:true}))})()",
    );
    await until(contents, status + ".includes('Restart Oya Browser')");
    assert.ok(await contents.executeJavaScript('document.activeElement === ' + control));
    assert.equal(config.privacyAtStartup(), !enabled);
  }
}

/** Check the current native setting after any write so an unintended live change fails the test. */
async function run() {
  config.load();
  assert.equal(privacyAtLaunch, stage === 'restricted' ? undefined : enabled);
  await checkSettings();
  await checkNetwork();
  console.log(
    'Global Privacy Control',
    stage,
    'verified in Settings, navigator, document and fetch on',
    process.versions.chrome,
  );
}
app
  .whenReady()
  .then(run)
  .then(() => {
    clearTimeout(deadline);
    app.exit(0);
  })
  .catch((error) => {
    console.error(error);
    app.exit(1);
  });
