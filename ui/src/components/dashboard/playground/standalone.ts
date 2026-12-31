/** Generate the complete Node example from the same editor snapshot Run consumes. */
import { compileScript, deadlineOf, usesNotes } from './script';
import { notesSetup } from './notes-standalone';
import {
  CAPTCHA_DEMO_LIMITS,
  PLAYBOOK_PREFIX,
  PLAYGROUND_PROFILE,
  PLAYGROUND_PROFILE_CAP,
  SDK_TIMEOUT_MS,
  TITLE_ATTEMPTS,
  TITLE_INTERVAL_MS,
} from './constants';

/** Match the tab operations available in the hosted editor, including native tab IDs. */
const operations = `const opened = new Set();
function pageUrl(value) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : '';
  } catch { return ''; }
}
const browser = {
  async openTab(value) {
    const url = pageUrl(value);
    if (!url) throw new Error('Enter an HTTP or HTTPS URL without embedded credentials.');
    const id = String(await session.openTab(url));
    opened.add(id);
    return id;
  },
  async tabs() {
    return (await session.tabs()).map(({ id, url, title }) => ({ id: String(id), url, title }));
  }
};`;

/** Only a tab opened by the current submission may satisfy its wait. */
const waitHelper = `async function waitForTab(id) {
  if (!opened.has(id)) throw new Error('waitForTab needs an id returned by browser.openTab in this run.');
  for (let attempt = 0; attempt < ${TITLE_ATTEMPTS}; attempt++) {
    const tab = (await browser.tabs()).find(item => item.id === id);
    if (tab?.title.trim() && pageUrl(tab.url)) return tab;
    await new Promise(resolve => setTimeout(resolve, ${TITLE_INTERVAL_MS}));
  }
  throw new Error('The tab opened, but it did not return a page title in time.');
}`;

/** Keep the allocation id if the SDK loses its connection while waiting for the browser. */
const trackStart = `let sessionId, pendingLaunch = false;
const stop = new AbortController();
let taskSignal = stop.signal;
process.once('SIGINT', () => stop.abort(new Error('Stopped.')));
async function trackLaunch(response, earlierLaunch) {
  // A rate-limited retry says nothing about a previous launch whose response was lost.
  if (response.status >= 400 && response.status < 500) pendingLaunch = earlierLaunch;
  if (!response.ok) return;
  const session = await response.clone().json();
  if (session.provider === 'oya-cloud' && !session.reused) sessionId = session.id;
  pendingLaunch = false;
}
async function trackedFetch(url, init) {
  const starting = new URL(url).pathname === '/api/browsers/start';
  const signals = [taskSignal, init?.signal].filter(Boolean);
  // Always collect the launch receipt so Ctrl+C can still close the browser.
  const earlierLaunch = pendingLaunch;
  if (starting) pendingLaunch = true;
  const response = await fetch(url, starting ? init : { ...init, signal: AbortSignal.any(signals) });
  if (starting) await trackLaunch(response, earlierLaunch);
  if (!starting || response.ok) taskSignal.throwIfAborted();
  return response;
}`;

/** Credentials come from the invoking environment. */
const preamble = (
  origin: string,
) => `if (!process.env.OYA_API_KEY) throw new Error('Set OYA_API_KEY to your project API key.');
${trackStart}

const baseUrl = process.env.OYA_BASE_URL ?? ${JSON.stringify(origin)};
const oya = new Oya({ apiKey: process.env.OYA_API_KEY, baseUrl, fetch: trackedFetch });
let session;
${operations}

${waitHelper}`;

/** Cleanup covers readiness errors as well as errors from the editor. */
const cleanup = `} finally {
  if (sessionId || pendingLaunch) {
    const cleanupSdk = new Oya({ apiKey: process.env.OYA_API_KEY, baseUrl });
    if (!sessionId) {
      // A lost reply may have launched a browser. Look up only this request, never start another.
      const rows = await cleanupSdk.control.sessions();
      sessionId = rows.find(row => row.provider === 'oya-cloud' && row.persona === options.profile && row.idempotencyKey === launchKey)?.id;
      if (!sessionId) throw new Error('Could not confirm browser startup. Check your cloud sessions.');
    }
    const result = await cleanupSdk.control.stop(sessionId);
    if (!result.sandboxRemoved) {
      const session = await cleanupSdk.control.session(sessionId);
      if (!['failed', 'stopped'].includes(session.state)) throw new Error('Check cloud session cleanup: ' + sessionId);
    }
  }
}
`;

/** Starting a browser only begins after its recovery transport and finally handler exist. */
const start = `const launchKey = process.env.OYA_LAUNCH_KEY || crypto.randomUUID();
const options = { provider: 'oya-cloud', idempotencyKey: launchKey };
async function startSession() {
  // A profile of its own, so the task never has your project's saved logins.
  const own = (await oya.personas.list()).find(p => p.name === '${PLAYGROUND_PROFILE}' && !p.isDefault);
  options.profile = (own ?? await oya.personas.create({ name: '${PLAYGROUND_PROFILE}', maxConcurrent: ${PLAYGROUND_PROFILE_CAP} })).id;
  stop.signal.throwIfAborted();
  try { return await oya.browser.start(options); }
  catch (error) {
    stop.signal.throwIfAborted();
    if (sessionId || (error.status >= 400 && error.status < 500)) throw error;
    // An uncertain response may already own a browser. Recover that same launch.
    console.error('Recovering start. If interrupted, retry with OYA_LAUNCH_KEY=' + launchKey);
    return oya.browser.start(options);
  }
}
try {
  session = await startSession();
  if (!sessionId || session.id !== sessionId || session.reused) throw Error('Expected a new cloud browser.');`;

/** Run the task until it ends, its time is up or Ctrl+C; each way the browser is closed after it. */
const run = (timeoutMs: number) => `  stop.signal.throwIfAborted();
  taskSignal = AbortSignal.any([stop.signal, AbortSignal.timeout(${timeoutMs})]);
  const deadline = new Promise((_, reject) => {
    const ended = () => reject(new Error(stop.signal.aborted ? 'Stopped.' : 'The run timed out.'));
    taskSignal.addEventListener('abort', ended, { once: true });
  });
  await Promise.race([runExample(), deadline]);`;

/** What an incomplete draft seems to use, by a word in it. */
const DRAFT_WORDS = [
  ['cdp', 'protocol'],
  ['playbook.navigate', 'replay'],
  ['project.', 'status'],
  ['.goto', 'goto'],
  ['.ask', 'ask'],
  ['.solveCaptcha', 'captcha'],
  ['captchaDemo.', 'captchaDemo'],
  ['.toPlaybook', 'save'],
  ['.play(', 'play'],
];

/** A temporarily incomplete draft still has a complete, selectable document. */
function usedOperations(source: string) {
  try {
    return new Set(compileScript(source).map((step) => step.op));
  } catch {
    return new Set<string>(DRAFT_WORDS.filter(([word]) => source.includes(word)).map(([, op]) => op));
  }
}

/** The same deadline Play uses; an unfinished draft gets the short one. */
function timeoutOf(source: string) {
  try {
    return deadlineOf(compileScript(source));
  } catch {
    return SDK_TIMEOUT_MS;
  }
}

/** The SDK calls added to `browser`, each only when the document uses it. */
const BROWSER_CALLS = {
  goto: `browser.goto = async (value) => {
  const url = pageUrl(value);
  if (!url) throw new Error('Enter an HTTP or HTTPS URL without embedded credentials.');
  await session.goto(url);
};`,
  ask: 'browser.ask = (prompt, values) => session.ask(prompt, values);',
  captcha: 'browser.solveCaptcha = () => session.solveCaptcha();',
  save: 'browser.toPlaybook = async (name) => session.toPlaybook(playgroundName(name));',
  play: 'browser.play = async (name, data) => session.play(playgroundName(name), data, { autoHeal: false });',
};

/** Only the three positive integer settings shared with Play can enter the exported expression. */
function captchaLimits() {
  const { frameStart, attempts, intervalMs } = CAPTCHA_DEMO_LIMITS;
  if (![frameStart, attempts, intervalMs].every((value) => Number.isSafeInteger(value) && value > 0))
    throw Error('Invalid CAPTCHA demo limits.');
  return `{"frameStart":${frameStart},"attempts":${attempts},"intervalMs":${intervalMs}}`;
}

/** The baked helper files and what each defines, by the calls that need it. */
const HELPERS = [
  {
    ops: ['captchaDemo'],
    file: process.env.NEXT_PUBLIC_CAPTCHA_EXAMPLE,
    call: `const captchaDemo = { verify: () => verifyCaptchaDemo(session, taskSignal, console.log, ${captchaLimits()}) };`,
  },
  {
    ops: ['protocol'],
    file: process.env.NEXT_PUBLIC_PROTOCOL_EXAMPLE,
    call: `const cdp = { version: async () => readProtocol(await oya.browser.get(session.id), taskSignal, baseUrl) };`,
  },
  {
    ops: ['replay'],
    file: process.env.NEXT_PUBLIC_REPLAY_EXAMPLE,
    call: 'const playbook = { navigate: url => replayNavigation(session, url) };',
  },
  {
    ops: ['status', 'events', 'profiles', 'vendors'],
    file: process.env.NEXT_PUBLIC_PROJECT_EXAMPLE,
    call: 'const project = projectReport(oya);',
  },
];

/** Keeps the copied file to the playground's own playbooks, as the page does. */
const nameCheck = `function playgroundName(name) {
  if (!name.startsWith('${PLAYBOOK_PREFIX}')) throw new Error('Start the playbook’s name with ${PLAYBOOK_PREFIX}');
  return name;
}`;

/** Include only the integration helpers used by this document, in their original readable form. */
function integrations(source: string) {
  const used = usedOperations(source);
  const helpers = HELPERS.filter(({ ops }) => ops.some((op) => used.has(op)));
  const calls = Object.entries(BROWSER_CALLS).filter(([op]) => used.has(op));
  const names = used.has('save') || used.has('play') ? [nameCheck] : [];
  return [...helpers.flatMap(({ file, call }) => [file, call]), ...names, ...calls.map(([, code]) => code)].join('\n');
}

/** The immutable opening keeps the editable task visible at the top of the module. */
const prefix =
  "import { Oya } from '@oya-ai/browser';\n\nasync function runExample() {\n// Editable code begins here.\n";

/** The number of fixed lines preceding the user's source in the full file. */
export const BODY_OFFSET = prefix.split('\n').length - 1;

/** Keep every typed character while the source is incomplete or temporarily invalid. */
export function exampleFile(source: string, origin: string) {
  const parts = usesNotes(source)
    ? [notesSetup(origin)]
    : [preamble(origin), integrations(source), '', start, run(timeoutOf(source)), cleanup];
  const suffix = ['', '// End editable code.', '}', '', ...parts].join('\n');
  return { text: prefix + source + suffix, range: { from: prefix.length, tail: suffix.length } };
}

/** Validate the active part before exporting an executable module. */
export function standaloneExample(source: string, origin: string) {
  compileScript(source);
  return exampleFile(source, origin).text;
}
