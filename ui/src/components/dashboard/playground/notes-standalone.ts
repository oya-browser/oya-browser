/** Compose the copied Notes file with the same page assertions and SDK workflow as the editor. */
import { AGENT_SCRIPT_TIMEOUT_MS } from './constants';
import { REFUSED } from './cloud-allocation';

/** Record an accepted cloud id before readiness, even when Stop or SIGINT races the response. */
const allocation = `let launch, sessionId;
async function trackedStart(url, init) {
  const starting = new URL(url).pathname === '/api/browsers/start';
  const response = await fetch(url, starting ? init : scoped(init, signal));
  if (starting && ${JSON.stringify([...REFUSED])}.includes(response.status)) launch = undefined;
  if (starting && response.ok) {
    const accepted = await response.clone().json();
    if (accepted.provider === 'oya-cloud' && !accepted.reused) sessionId = accepted.id;
  }
  signal.throwIfAborted();
  return response;
}

async function open(profile, nonce) {
  signal.throwIfAborted();
  launch = nonce;
  const sdk = new Oya({ ...options, fetch: trackedStart });
  const browser = await sdk.browser.start({ provider: 'oya-cloud', profile, idempotencyKey: launch });
  if (!sessionId || sessionId !== browser.id || browser.reused) throw Error('Expected a new cloud browser.');
  return sessionId;
}

async function close() {
  if (!launch) return;
  const sdk = client(AbortSignal.timeout(cleanupMs));
  if (!sessionId) {
    const rows = await sdk.control.sessions();
    sessionId = rows.find(r => r.provider === 'oya-cloud' && r.idempotencyKey === launch)?.id;
  }
  if (!sessionId) throw Error('Start not confirmed.');
  const result = await sdk.control.stop(sessionId);
  if (!result.sandboxRemoved && !['failed', 'stopped'].includes((await sdk.control.session(sessionId)).state))
    throw Error('Stop not confirmed.');
  launch = sessionId = undefined;
}`;

/** Stop affects the task, while its independently bounded cleanup is always awaited. */
const runtime = `const options = { apiKey: process.env.OYA_API_KEY, baseUrl };
const stop = new AbortController();
const signal = AbortSignal.any([stop.signal, AbortSignal.timeout(${AGENT_SCRIPT_TIMEOUT_MS})]);
process.once('SIGINT', () => stop.abort());

function scoped(init, scope) {
  return { ...init, signal: init.signal ? AbortSignal.any([init.signal, scope]) : scope };
}
function client(scope) {
  return new Oya({ ...options, fetch: (url, init) => fetch(url, scoped(init, scope)) });
}

${allocation}

const notes = {
  savedLogin: () => savedLogin({ client, signal, open, close, log: console.log, page: notesPage })
};
await runExample();
`;

/** Only public source and the API origin appear in the editor. */
export function notesSetup(origin: string) {
  return `${process.env.NEXT_PUBLIC_NOTES_EXAMPLE}
${process.env.NEXT_PUBLIC_NOTES_PAGE_EXAMPLE}
if (!process.env.OYA_API_KEY) throw Error('Set OYA_API_KEY to your project API key.');
const baseUrl = process.env.OYA_BASE_URL ?? ${JSON.stringify(origin)};
${runtime}`;
}
