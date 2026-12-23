/**
 * Real Electron check of saved passwords, against a real local server: one import from Settings reaches both the
 * list on this device and the server's store for agents, a sign-in page then offers the account, Fill enters it,
 * and all of it survives a restart. Sites are answered inside Electron, so it needs no network. The keychain is
 * Chromium's mock one. Run: npm run test:passwords.
 */
/* global window, document */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from '@playwright/test';
import { developmentExecutable } from '../../src/dev/launch.ts';

const KEY = 'passwords-key';
const PORT = 7000 + Math.floor(Math.random() * 1000);
const BASE = `http://127.0.0.1:${PORT}`;
const PASSWORD = 'correct, "horse"';
const root = fileURLToPath(new URL('../../', import.meta.url));
const shots = process.env.OYA_SHELL_SCREENSHOTS || join(tmpdir(), 'oya-passwords');

/** The sign-in shapes a fill has to handle or refuse, by path. */
const PAGES = {
  '/login':
    '<form method="post" action="/in"><input name="u" type="email"><input name="p" type="password"><button>Sign in</button></form>',
  '/script': '<form id="f"><input name="u"><input name="p" type="password"><button>Sign in</button></form>',
  '/login/first': '<form method="post" action="/in"><input name="u" type="email"><button>Next</button></form>',
  '/loose': '<div><input name="u"><input name="p" type="password"></div>',
  '/signup':
    '<form method="post"><input name="u"><input name="p" type="password"><input name="p2" type="password"></form>',
  '/get': '<form method="get" action="/in"><input name="u"><input name="p" type="password"></form>',
  '/tab': '<form target="_blank"><input name="u"><input name="p" type="password"><button>Sign in</button></form>',
  '/news': '<form method="post"><input name="u" type="email"><button>Subscribe</button></form>',
};

/** Waits until `check` returns something, or fails with `what`. */
async function until(check, what, ms = 15000) {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    const value = await check().catch(() => null);
    if (value) return value;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Timed out waiting for ${what}`);
}

const [dataDir, profile] = await Promise.all(
  ['server', 'profile'].map((n) => mkdtemp(join(tmpdir(), `oya-passwords-${n}-`))),
);
await mkdir(shots, { recursive: true });
await writeFile(join(profile, 'config.json'), JSON.stringify({ ui: { importOffered: true } }));
const csv = join(dataDir, 'export.csv');
const quoted = `"${PASSWORD.replaceAll('"', '""')}"`;
await writeFile(
  csv,
  `name,url,username,password,note\nShop,https://shop.test/,ada@shop.test,${quoted},\n` +
    `Two,https://two.test/login,ada,pw-a,\nTwo,https://two.test/login,bo,pw-b,\nApp,android://app,cy,pw,\n`,
);
const serverEnv = { ...process.env, PORT: String(PORT), OYA_STORAGE: 'file', OYA_DATA_DIR: dataDir, API_KEYS: KEY };
for (const name of ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY', 'DATABASE_URL', 'OPENAI_API_KEY', 'DAYTONA_API_KEY'])
  delete serverEnv[name];
serverEnv.DOTENV_CONFIG_PATH = join(dataDir, 'no-env');
const server = spawn(process.execPath, ['src/index.ts'], {
  cwd: join(root, '../server'),
  env: serverEnv,
  stdio: 'ignore',
});

/** The shell page. A restart restores tabs, and one of those can come first. */
async function shellOf(app) {
  for (const page of app.windows()) if (await page.evaluate(() => !!window.oyaBrowser)) return page;
  return null;
}

/** Starts Oya on the same profile, connected, in Human Mode, with its sites and file dialog answered here. */
async function start() {
  const app = await electron.launch({
    executablePath: process.env.OYA_TEST_EXECUTABLE || developmentExecutable(),
    args: [root, '--use-mock-keychain'],
    cwd: root,
    env: {
      ...process.env,
      OYA_USER_DATA_DIR: profile,
      OYA_API_KEY: KEY,
      OYA_SERVER_URL: `ws://127.0.0.1:${PORT}/ws`,
      OYA_REMOTE_DEBUGGING_PORT: '0',
    },
  });
  const shell = await until(() => shellOf(app), 'the shell');
  shell.setDefaultTimeout(8000);
  await until(() => shell.evaluate(() => window.oyaBrowser.getStatus().then((s) => !!s.connected)), 'the connection');
  await shell.waitForFunction(() => document.body.classList.contains('mode-browsing'));
  await app.evaluate(
    ({ BrowserWindow, dialog, webContents, session }, { csv, pages }) => {
      // The test never takes the real keyboard focus, so the window says it has it.
      for (const win of BrowserWindow.getAllWindows()) win.isFocused = () => true;
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [csv] });
      const html = (url) => {
        const { pathname } = new URL(url);
        const body = pages[pathname] ?? 'Signed in';
        return new Response(`<!doctype html><title>${pathname}</title><style>input{display:block}</style>${body}`, {
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        });
      };
      const jars = new Set(webContents.getAllWebContents().map((page) => page.session));
      jars.delete(session.defaultSession);
      for (const jar of jars) jar.protocol.handle('https', (request) => html(request.url));
    },
    { csv, pages: PAGES },
  );
  return { app, shell };
}

/** Runs `code` in the site page at `path`, through Electron. */
const inPage = (app, path, code) =>
  app.evaluate(
    ({ webContents }, { path, code }) =>
      webContents
        .getAllWebContents()
        .find((page) => page.getURL().includes(path))
        .executeJavaScript(code, true),
    { path, code },
  );

/** Real input on the site page at `path`, with `key` held: a click on its button, or Enter in its password. */
async function pressHeld(app, path, press, key) {
  const at = await inPage(
    app,
    path,
    `(() => { document.querySelector('[type=password]').focus(); const r = document.querySelector('button').getBoundingClientRect();
      return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; })()`,
  );
  await app.evaluate(
    ({ webContents }, { path, press, key, at }) => {
      const page = webContents.getAllWebContents().find((one) => one.getURL().includes(path));
      const send = (type, more) => page.sendInputEvent({ type, modifiers: [key], ...more });
      if (press === 'click')
        for (const type of ['mouseDown', 'mouseUp']) send(type, { ...at, button: 'left', clickCount: 1 });
      else for (const type of ['rawKeyDown', 'char', 'keyUp']) send(type, { keyCode: 'Enter' });
    },
    { path, press, key, at },
  );
}

/** Every open page with a password in its address. */
const leaked = (app) =>
  app.evaluate(({ webContents }) =>
    webContents
      .getAllWebContents()
      .map((page) => page.getURL())
      .filter((url) => /[?&]p=/.test(url)),
  );

/** What the page's fields hold. */
const fields = (app, path) => inPage(app, path, `[...document.querySelectorAll('input')].map((i) => i.value)`);

/** Opens `url` in the tab in view and waits for it to load. */
async function visit({ app, shell }, url) {
  await shell.evaluate((to) => window.oyaBrowser.navigate(to), url);
  await until(() => inPage(app, url, `document.readyState === 'complete'`), url);
}

const bar = '#sign-in-bar';
/** Long enough for a form report to have arrived, had there been one. */
const settle = () => new Promise((r) => setTimeout(r, 1200));

let running;
try {
  await until(async () => (await fetch(`${BASE}/health`)).ok, 'the server');
  running = await start();
  let { app, shell } = running;
  const errors = [];
  shell.on('pageerror', (e) => errors.push(e.message));

  // 1. One import, both places, said beside the button.
  await shell.evaluate(() => window.oyaBrowser.changeControl('acquire'));
  await shell.locator('#conn-pill').click();
  await shell.locator('#profiles-settings').click();
  await shell.locator('#settings-nav-logins').click();
  await shell.locator('#import-passwords').click();
  const status = shell.locator('#password-import-status');
  await status.filter({ hasText: 'added' }).waitFor();
  assert.equal(
    await status.textContent(),
    '3 added, 1 skipped (1 without a usable website address). Your agents can use 2 of them, one per website. ' +
      'Delete the CSV file: its passwords aren’t encrypted.',
  );
  await shell.locator('.personal-logins li').nth(2).waitFor();
  await shell.screenshot({ path: join(shots, 'settings.png') });
  const auth = { headers: { Authorization: `Bearer ${KEY}` } };
  const { personas } = await (await fetch(`${BASE}/api/personas`, auth)).json();
  const kept = await Promise.all(
    personas.map(
      async ({ id }) => (await (await fetch(`${BASE}/api/personas/${id}/credentials`, auth)).json()).credentials,
    ),
  );
  assert.deepEqual(
    kept.flat().map((login) => `${login.domain} ${login.username}`),
    ['shop.test ada@shop.test', 'two.test ada'],
  );
  await shell.keyboard.press('Escape');

  // 2. After a restart, the page offers the account by itself and holds nothing until Fill.
  await app.close();
  running = await start();
  ({ app, shell } = running);
  shell.on('pageerror', (e) => errors.push(e.message));
  await shell.evaluate(() => window.oyaBrowser.changeControl('acquire'));
  for (const path of ['/login', '/script', '/loose']) {
    await visit(running, `https://www.shop.test${path}`);
    await shell.locator(bar).waitFor();
    assert.match(await shell.locator(bar).innerText(), /Sign in as\s+ada@shop\.test\s*\?\s*Saved for shop\.test/);
    assert.deepEqual(await fields(app, path), ['', ''], `${path} is empty before Fill`);
    if (path === '/loose') await shell.screenshot({ path: join(shots, 'offer.png') });
    await shell.locator('#sign-in-fill').click();
    await until(async () => (await fields(app, path))[1] === PASSWORD, `${path} to be filled`);
    assert.equal((await fields(app, path))[0], 'ada@shop.test');
    await shell.locator(bar).waitFor({ state: 'detached' });
    if (path !== '/script') continue;
    // No script takes this form: sending it would write the password into the address.
    for (const send of [
      `document.querySelector('button').click()`,
      `document.forms[0].submit()`,
      `document.forms[0].onsubmit = (e) => e.stopPropagation(), document.querySelector('button').click()`,
    ]) {
      await inPage(app, path, send);
      await settle();
      assert.equal(await inPage(app, path, 'location.search'), '', send);
    }
    // Held down, these keys send the form to a tab or window of its own, where this page cannot stop it.
    for (const key of ['shift', process.platform === 'darwin' ? 'meta' : 'control'])
      for (const press of ['click', 'Enter']) {
        await pressHeld(app, path, press, key);
        await settle();
        assert.deepEqual(await leaked(app), [], `${key} and ${press}`);
      }
  }

  // 3. Username first: the name alone, then a choice of accounts elsewhere.
  await visit(running, 'https://shop.test/login/first');
  await shell.locator('#sign-in-fill').click();
  await until(async () => (await fields(app, '/login/first'))[0] === 'ada@shop.test', 'the username step');
  await visit(running, 'https://two.test/login');
  await shell.locator(bar).filter({ hasText: '2 saved logins for this site' }).waitFor();
  await shell.locator('#sign-in-choose').click();
  await shell.locator('.password-dialog li', { hasText: 'bo' }).getByRole('button', { name: 'Fill' }).click();
  await until(async () => (await fields(app, '/login'))[1] === 'pw-b', 'the chosen account');

  // 4. Pages that must not be offered anything, and one whose offer is put away.
  for (const url of [
    'https://shop.test/signup',
    'https://shop.test/get',
    'https://shop.test/tab',
    'https://shop.test/news',
    'https://login.shop.test/login',
  ]) {
    await visit(running, url);
    await settle();
    assert.equal(await shell.locator(bar).count(), 0, `${url} is offered nothing`);
  }
  await visit(running, 'https://shop.test/login');
  await shell.locator('#sign-in-dismiss').click();
  await settle();
  assert.equal(await shell.locator(bar).count(), 0);
  assert.deepEqual(errors, [], 'no page errors');
  console.log('passwords: ok');
} catch (error) {
  await running?.shell.screenshot({ path: join(shots, 'failure.png') }).catch(() => {});
  throw error;
} finally {
  await running?.app.close().catch(() => {});
  server.kill();
  await Promise.all([dataDir, profile].map((dir) => rm(dir, { recursive: true, force: true, maxRetries: 10 })));
}
