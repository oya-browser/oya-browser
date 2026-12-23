/**
 * The real desktop app under a throwaway profile, with a person at it: every click, key and wheel turn
 * goes in through Chromium's input pipeline (trusted events), so the recorder sees what it sees in use.
 */
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { developmentExecutable } from '../../browser/src/dev/launch.ts';
import { _electron as electron } from '../../ui/node_modules/playwright/index.mjs';

/** The browser package: what Electron runs. */
const BROWSER = fileURLToPath(new URL('../../browser/', import.meta.url));
/** How long the person waits for something to show before giving up. */
const PATIENCE_MS = 20_000;
/** A person's pause after a click or key, and between two keys. */
const BEAT_MS = 350;
const KEY_MS = 70;
/** How long a run of the recording may take in all. */
const RUN_MS = 180_000;
/** How long the app may take to quit before it is ended. */
const CLOSE_MS = 5000;
/** The states a run ends in. */
const ENDED = ['succeeded', 'failed', 'stopped', 'interrupted', 'outcome-unknown', 'paused'];

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** In-page: the first element showing for `target` (a CSS selector, or `text=…` for exact text), shadow roots included. */
const FIND = `(target) => {
  const roots = [document];
  for (let i = 0; i < roots.length; i++) for (const n of roots[i].querySelectorAll('*')) if (n.shadowRoot) roots.push(n.shadowRoot);
  const shows = (n) => { const r = n.getBoundingClientRect(); return r.width > 1 && r.height > 1 && n.checkVisibility({ visibilityProperty: true }); };
  const words = (n) => (n.innerText ?? n.textContent ?? '').replace(/\\s+/g, ' ').trim();
  if (!target.startsWith('text=')) return roots.flatMap((r) => [...r.querySelectorAll(target)]).find(shows);
  const all = roots.flatMap((r) => [...r.querySelectorAll('a,button,output,[role],label,summary,span,div,li,p,h1,h2,h3,td,th')]);
  return all.filter((n) => shows(n) && words(n) === target.slice(5)).at(-1);
}`;

/** Whether this is a Linux CI runner, which has no screen or Electron sandbox of its own. */
const LINUX_CI = process.platform === 'linux' && process.env.CI === 'true';

/** A virtual screen for one app: on a shared one, another app starting takes the focus and pointer, which closes menus. */
async function ownScreen() {
  const args = ['-displayfd', '3', '-screen', '0', '1280x1024x24', '-nolisten', 'tcp'];
  const server = spawn('Xvfb', args, { stdio: ['ignore', 'ignore', 'ignore', 'pipe'] });
  const [number] = await Promise.race([
    once(server.stdio[3], 'data'),
    once(server, 'exit').then(() => Promise.reject(Error('Xvfb did not start'))),
  ]);
  return { env: { DISPLAY: ':' + String(number).trim() }, close: () => server.kill() };
}

/** Launches the app; `person` acts in the tab in view, `shell` is the app's own window. */
export async function launch() {
  const profile = await mkdtemp(join(tmpdir(), 'oya-recorder-eval-'));
  await writeFile(join(profile, 'config.json'), JSON.stringify({ ui: { importOffered: true } }));
  const screen = LINUX_CI ? await ownScreen() : null;
  const app = await electron.launch({
    executablePath: process.env.OYA_TEST_EXECUTABLE || developmentExecutable(),
    // A CI runner refuses Electron's sandbox until root sets up its helper; CI only visits the practice site.
    args: [...(LINUX_CI ? ['--no-sandbox'] : []), BROWSER],
    cwd: BROWSER,
    env: {
      ...process.env,
      ...screen?.env,
      OYA_USER_DATA_DIR: profile,
      OYA_API_KEY: '',
      OYA_AUTO_CONNECT: 'false',
      OYA_SERVER_URL: '',
      OYA_REMOTE_DEBUGGING_PORT: '0',
    },
  });
  const running = app.process();
  const log = [];
  running.stderr.on('data', (d) => log.push(String(d)));
  running.stdout.on('data', (d) => log.push(String(d)));
  const close = async () => {
    await Promise.race([app.close().catch(() => {}), sleep(CLOSE_MS)]);
    running.kill('SIGKILL'); // a page that hung must not leave its app behind
    screen?.close();
    await rm(profile, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
  };
  try {
    const shell = await ready(app);
    return { app, shell, log, close, person: new Person(app, shell), studio: new Studio(shell) };
  } catch (error) {
    await close();
    throw error;
  }
}

/** The app's own window. Not firstWindow(): now and then that is the shield the app lays over pages, which is never ready. */
async function shellOf(app) {
  for (const end = Date.now() + PATIENCE_MS; Date.now() < end; await sleep(50)) {
    const shell = app.windows().find((w) => w.url().includes('/renderer/index.html'));
    if (shell) return shell;
  }
  throw Error('the app never opened its window');
}

/** The app's own window, once it answers. */
async function ready(app) {
  const shell = await shellOf(app);
  await shell.waitForFunction(() => document.documentElement.dataset.ready === 'true');
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBox = async () => ({ response: 1 }); // "Run workflow"
  });
  return shell;
}

/** Someone using the tab in view. */
class Person {
  constructor(app, shell) {
    this.app = app;
    this.shell = shell;
  }

  /** Runs `code` in the page in view. */
  eval(code) {
    return this.app.evaluate(
      ({ BrowserWindow }, code) =>
        BrowserWindow.getAllWindows()[0].getBrowserView().webContents.executeJavaScript(code, true),
      code,
    );
  }

  /** Human Mode: during a run the app covers the page with its own shield until the person takes over. */
  async takeOver() {
    const { ok, error } = await this.shell.evaluate(() => window.oyaBrowser.changeControl('acquire'));
    if (ok === false) throw Error('Human Mode refused: ' + error);
    await sleep(BEAT_MS);
  }

  /** The ids of every open page. */
  pages() {
    return this.app.evaluate(({ webContents }) => webContents.getAllWebContents().map((w) => w.id));
  }

  /** What `code` answers in each tab opened since `before` (from pages()): the recording's own tab proves nothing about a replay. */
  since(before, code) {
    return this.app.evaluate(
      ({ webContents }, { before, code }) => {
        const opened = webContents
          .getAllWebContents()
          .filter((w) => !before.includes(w.id) && /^https?:/.test(w.getURL()));
        return Promise.all(opened.map((w) => w.executeJavaScript(code).catch(() => undefined)));
      },
      { before, code },
    );
  }

  /** Human Mode: during a run the app covers the page with its own shield until the person takes over. */
  async takeOver() {
    const { ok, error } = await this.shell.evaluate(() => window.oyaBrowser.changeControl('acquire'));
    if (ok === false) throw Error('Human Mode refused: ' + error);
    await sleep(BEAT_MS);
  }

  /** What `code` answers in every open tab, the one in view first: a replay may leave its result in another. */
  everywhere(code) {
    return this.app.evaluate(async ({ webContents, BrowserWindow }, code) => {
      const front = BrowserWindow.getAllWindows()[0].getBrowserView()?.webContents;
      const pages = webContents.getAllWebContents().filter((w) => w !== front && /^https?:/.test(w.getURL()));
      const read = (w) => w.executeJavaScript(code).catch(() => undefined);
      return Promise.all([...(front ? [front] : []), ...pages].map(read));
    }, code);
  }

  /** Sends trusted input events to the page in view. */
  input(events) {
    return this.app.evaluate(({ BrowserWindow }, events) => {
      const wc = BrowserWindow.getAllWindows()[0].getBrowserView().webContents;
      for (const event of events) wc.sendInputEvent(event);
    }, events);
  }

  /**
   * The address bar, until the page is on screen. Loaded is not enough: Chromium drops clicks and keys on a page it has
   * not drawn yet, and a cold CI runner can take seconds to draw its first one.
   */
  async go(url) {
    await this.shell.evaluate((url) => window.oyaBrowser.navigate(url), url).catch(() => {});
    await this.until(`location.href !== 'about:blank' && performance.getEntriesByName('first-paint').length`);
    await sleep(BEAT_MS * 3);
  }

  /** Waits until `code` is true in the page, across navigations. */
  async until(code, ms = PATIENCE_MS) {
    const deadline = Date.now() + ms;
    for (;;) {
      if (await this.eval(`!!(${code})`).catch(() => false)) return;
      if (Date.now() > deadline) throw Error(`the page never showed: ${code}`);
      await sleep(200);
    }
  }

  /** Waits until `target` shows. */
  see(target, ms) {
    return this.until(`(${FIND})(${JSON.stringify(target)})`, ms).catch(() => {
      throw Error(`the page never showed ${target}`);
    });
  }

  /** Where `target` is, scrolled into view and still. One that goes away meanwhile is waited for again. */
  async spot(target) {
    await this.see(target);
    const at = `(() => { const n = (${FIND})(${JSON.stringify(target)}); if (!n) return null; n.scrollIntoView({ block: 'nearest' });
      const r = [...n.getClientRects()].find((r) => r.width > 1) || n.getBoundingClientRect();
      return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; })()`;
    let was = await this.eval(at);
    for (;;) {
      await sleep(BEAT_MS);
      const now = await this.eval(at);
      if (now && now.x === was?.x && now.y === was?.y) return now;
      if (!now) await this.see(target);
      was = now;
    }
  }

  async hover(target) {
    const p = await this.spot(target);
    await this.input([
      { type: 'mouseMove', x: p.x - 3, y: p.y - 3 },
      { type: 'mouseMove', ...p },
    ]);
    await sleep(BEAT_MS);
    return p;
  }

  async click(target, times = 1) {
    const p = await this.hover(target);
    for (let clickCount = 1; clickCount <= times; clickCount++) {
      await this.input([{ type: 'mouseDown', ...p, button: 'left', clickCount }]);
      await sleep(KEY_MS);
      await this.input([{ type: 'mouseUp', ...p, button: 'left', clickCount }]);
    }
    await sleep(BEAT_MS);
  }

  /** Clicks part of the way along `target` (a slider's track, a date field's first part). */
  async clickAt(target, along) {
    await this.see(target);
    const r = await this.eval(
      `(() => { const r = (${FIND})(${JSON.stringify(target)}).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`,
    );
    await this.clickPoint({ x: Math.round(r.x + r.w * along), y: Math.round(r.y + r.h / 2) });
  }

  /** Clicks `target` inside the same-site frame `frame`. */
  async clickIn(frame, target) {
    const p = await this
      .eval(`(() => { const f = document.querySelector(${JSON.stringify(frame)}); const a = f.getBoundingClientRect();
      const b = f.contentDocument.querySelector(${JSON.stringify(target)}).getBoundingClientRect();
      return { x: Math.round(a.x + f.clientLeft + b.x + b.width / 2), y: Math.round(a.y + f.clientTop + b.y + b.height / 2) }; })()`);
    await this.clickPoint(p);
  }

  /** One left click at a point. */
  async clickPoint(p) {
    await this.input([
      { type: 'mouseMove', ...p },
      { type: 'mouseDown', ...p, button: 'left', clickCount: 1 },
    ]);
    await sleep(KEY_MS);
    await this.input([{ type: 'mouseUp', ...p, button: 'left', clickCount: 1 }]);
    await sleep(BEAT_MS);
  }

  /** The toolbar's Back. */
  async back() {
    await this.shell.evaluate(() => window.oyaBrowser.goBack());
    await sleep(BEAT_MS * 3);
  }

  /** Types into whatever has focus, key by key. */
  async type(text) {
    for (const keyCode of text) {
      await this.input(['keyDown', 'char', 'keyUp'].map((type) => ({ type, keyCode })));
      await sleep(KEY_MS);
    }
    await sleep(BEAT_MS);
  }

  /** One named key: Return, Tab, Down, Escape, Backspace… */
  async press(keyCode, modifiers = []) {
    const events = [{ type: 'keyDown', keyCode, modifiers }];
    if (keyCode === 'Return') events.push({ type: 'char', keyCode, modifiers });
    await this.input([...events, { type: 'keyUp', keyCode, modifiers }]);
    await sleep(BEAT_MS);
  }

  async wheel(dy) {
    await this.input([{ type: 'mouseWheel', x: 300, y: 300, deltaX: 0, deltaY: -dy, canScroll: true }]);
    await sleep(BEAT_MS * 2);
  }
}

/** The Record pane: record, stop, and Test. */
class Studio {
  constructor(shell) {
    this.shell = shell;
  }

  state() {
    return this.shell.evaluate(() => window.oyaBrowser.workspace({ type: 'get' }));
  }

  record() {
    return this.shell.evaluate(() => window.oyaBrowser.startRecording());
  }

  async stop() {
    await this.shell.evaluate(() => window.oyaBrowser.stopRecording());
    return this.state();
  }

  /** Runs the recording as the Test button does, and answers its finished run. */
  async test(options = {}) {
    await this.shell.evaluate((o) => window.oyaBrowser.workspace({ type: 'validate', ...o }), options);
    return this.settled();
  }

  /** Continue, on a run that waits for the person. */
  async resume() {
    await this.shell.evaluate(() => window.oyaBrowser.workspace({ type: 'control', command: 'resume' }));
    await sleep(BEAT_MS);
    return this.settled();
  }

  /** The run once it ends or waits for the person. */
  async settled() {
    const deadline = Date.now() + RUN_MS;
    for (;;) {
      const { run } = await this.state();
      if (ENDED.includes(run?.status)) return run;
      if (Date.now() > deadline) return { ...run, status: 'timeout' };
      await sleep(500);
    }
  }
}
