/**
 * External CAPTCHA solving: the solver services this server can call and the
 * create-then-poll exchange they share. Used where the browser's provider has
 * no native solver (Oya Cloud, self-hosted, plain CDP).
 */

import { setTimeout as sleep } from 'timers/promises';
import { HttpError } from '../../platform/errors.ts';
import { Status } from '../../platform/http-status.ts';
import {
  CAPTCHA_POLL_MS,
  CAPTCHA_REQUEST_TIMEOUT_MS,
  CAPTCHA_V3_MIN_SCORE,
  DEFAULT_CAPTCHA_TIMEOUT_MS,
} from './constants.ts';

/** CapSolver's task type for each challenge; anything else is treated as reCAPTCHA v2. */
const CAPSOLVER_TASKS = {
  turnstile: 'AntiTurnstileTaskProxyLess',
  hcaptcha: 'HCaptchaTaskProxyLess',
  recaptcha_v3: 'ReCaptchaV3TaskProxyLess',
};

/** 2Captcha's task type for each challenge; anything else is treated as reCAPTCHA v2. It has no hCaptcha task. */
const TWOCAPTCHA_TASKS = {
  turnstile: 'TurnstileTaskProxyless',
  recaptcha_v3: 'RecaptchaV3TaskProxyless',
};

/** The task for a challenge, by the solver's own table of type names. */
const taskOf = (tasks, fallback, type, sitekey, url) => ({
  type: Object.hasOwn(tasks, type) ? tasks[type] : fallback,
  websiteURL: pageAddress(url),
  websiteKey: sitekey,
});

/**
 * The page's address as a solver needs it: where the challenge is, without the query or fragment.
 * Those can hold a reset token or a person's identifiers, and the solver never opens the page.
 */
function pageAddress(url: string) {
  if (!URL.canParse(url)) return url;
  const { origin, pathname } = new URL(url);
  return origin + pathname;
}

/**
 * 2Captcha's task. It stopped offering hCaptcha, and sending one as a reCAPTCHA would be paid for
 * and never solve, so that is refused before anything is sent. Its reCAPTCHA v3 task needs a score.
 */
function twoCaptchaTask(type, sitekey, url) {
  if (type === 'hcaptcha') throw new HttpError(Status.UNPROCESSABLE, NO_HCAPTCHA, { code: NO_HCAPTCHA_CODE });
  const task = taskOf(TWOCAPTCHA_TASKS, 'RecaptchaV2TaskProxyless', type, sitekey, url);
  return type === 'recaptcha_v3' ? { ...task, minScore: CAPTCHA_V3_MIN_SCORE } : task;
}

/** Marks a failure that is about the page or the wait, not the solver's account: true whoever's key was used. */
export const NOT_THE_SOLVER = 'not_the_solver';

/** Marks a solve given up on while the solver was still working: it may yet finish the task and charge for it. */
export const TIMED_OUT = 'solve_timed_out';

/** Marks the refusal of an hCaptcha, so a lent solve can word it without naming the lender's solver. */
export const NO_HCAPTCHA_CODE = 'no_hcaptcha';

/** What a person is told when 2Captcha is asked for the one challenge it does not solve. */
const NO_HCAPTCHA = '2Captcha does not solve hCaptcha. Choose CapSolver in Settings > Verification.';

/**
 * Each solver service: the name a person knows it by, its endpoints and its task for a challenge.
 * Both speak the same create-then-poll messages, so only these differ.
 */
const SOLVERS = {
  capsolver: {
    name: 'CapSolver',
    create: 'https://api.capsolver.com/createTask',
    result: 'https://api.capsolver.com/getTaskResult',
    taskFor: (type, sitekey, url) => taskOf(CAPSOLVER_TASKS, 'ReCaptchaV2TaskProxyLess', type, sitekey, url),
  },
  '2captcha': {
    name: '2Captcha',
    create: 'https://api.2captcha.com/createTask',
    result: 'https://api.2captcha.com/getTaskResult',
    taskFor: twoCaptchaTask,
  },
};

/** The solver used when a key is saved and no solver is named. */
export const DEFAULT_CAPTCHA_SOLVER = 'capsolver';

/** The solver ids a setting may name; the config validator reads this so the two lists cannot drift apart. */
export const CAPTCHA_SOLVERS = Object.keys(SOLVERS);

/** 2Captcha's code for a wrong API key. */
const KEY_REJECTED = 'ERROR_KEY_DOES_NOT_EXIST';
/** CapSolver's one code for a wrong key, an empty account and a key idle for 60 days: it does not say which. */
const KEY_OR_BALANCE = 'ERROR_KEY_DENIED_ACCESS';
/** The error code, from either solver, for an account with no credit. */
const NO_BALANCE = 'ERROR_ZERO_BALANCE';

/** What a person can do about each refusal they can fix themselves, by the solver's error code. */
const FIXABLE = {
  [KEY_REJECTED]: (name) => `${name} rejected the API key. Check it in Settings > Verification.`,
  [KEY_OR_BALANCE]: (name) =>
    `${name} refused the API key: it is wrong, unused for 60 days, or the account has no balance. Check the key and balance in your ${name} account.`,
  [NO_BALANCE]: (name) => `${name} has no balance left. Top up your ${name} account, then try again.`,
};

/**
 * A solver's refusal as something a person can act on: what to fix where they can fix it,
 * otherwise the solver's own reason.
 */
function solverError(solver, answer) {
  const code = answer.errorCode;
  if (Object.hasOwn(FIXABLE, code)) return new HttpError(Status.CONFLICT, FIXABLE[code](solver.name));
  return new HttpError(Status.BAD_GATEWAY, answer.errorDescription || code || 'solver failed');
}

/** A poll's answer: the token once ready, nothing while the solver is still working. */
function tokenOf(solver, answer) {
  if (answer.status === 'failed') throw solverError(solver, answer);
  if (answer.status !== 'ready') return null;
  return answer.solution?.token || answer.solution?.gRecaptchaResponse || null;
}

/** The solver settings, read from `env` on every call so a test can pass its own. */
const cfg = (env = process.env) => ({
  provider: env.OYA_CAPTCHA_PROVIDER || DEFAULT_CAPTCHA_SOLVER,
  key: env.OYA_CAPTCHA_API_KEY || '',
  timeoutMs: Number(env.OYA_CAPTCHA_TIMEOUT_MS) || DEFAULT_CAPTCHA_TIMEOUT_MS,
});

/** Whether an external solver API key is set. */
export const isConfigured = (env = process.env) => !!cfg(env).key;

/**
 * Solve via the configured external service.
 * @returns {Promise<{ token: string }>}
 */
export async function solveExternally(type, sitekey, url, env = process.env) {
  const job = solverJob(sitekey, env);
  const taskId = await createTask(job, type, sitekey, url);
  return awaitToken(job, taskId);
}

/** The configured solver and its key, or the reason a solve cannot start. */
function solverJob(sitekey, env) {
  const { provider, key, timeoutMs } = cfg(env);
  if (!Object.hasOwn(SOLVERS, provider)) throw new HttpError(Status.BAD_REQUEST, unknownSolver(provider));
  if (!key) throw new HttpError(Status.CONFLICT, NO_KEY);
  if (!sitekey)
    throw new HttpError(Status.UNPROCESSABLE, 'No sitekey found for the challenge', { code: NOT_THE_SOLVER });
  return { provider, key, timeoutMs, solver: SOLVERS[provider] };
}

/** A self-hosted server can still name a solver that does not exist, in OYA_CAPTCHA_PROVIDER. */
const unknownSolver = (provider) => `Unknown CAPTCHA solver: ${provider}. Use ${CAPTCHA_SOLVERS.join(' or ')}.`;
/** What a person is told when a solver is chosen and its key is not saved. */
const NO_KEY = 'No solver API key saved. Add it in Settings > Verification, or set OYA_CAPTCHA_API_KEY.';

/** Submits the challenge to the solver and returns its task id. */
async function createTask(job, type, sitekey, url) {
  const { provider, key, solver } = job;
  const task = solver.taskFor(type, sitekey, url);
  const created = await postJson(job, solver.create, { clientKey: key, task });
  if (!created.taskId) throw new Error(`${provider} did not return a task id`);
  return created.taskId;
}

/** Polls the task until the solver answers, fails or the timeout passes. */
async function awaitToken(job, taskId) {
  const { key, solver, timeoutMs } = job;
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await sleep(CAPTCHA_POLL_MS);
    const token = tokenOf(solver, await postJson(job, solver.result, { clientKey: key, taskId }));
    if (token) return { token };
  }
  throw new HttpError(Status.GATEWAY_TIMEOUT, 'CAPTCHA solve timed out', { code: TIMED_OUT });
}

/**
 * One JSON POST to the solver. A solver explains a refusal in the body, CapSolver with a 400 or
 * 401 beside it, so the body is read before the status is judged.
 */
async function postJson({ provider, solver }, endpoint, body) {
  const res = await post(endpoint, body);
  const answer = await res.json().catch(() => null);
  if (answer?.errorId) throw solverError(solver, answer);
  // An answer that cannot be read is a failure even with a 200: read as "still working" it would be polled to the timeout.
  if (!res.ok || !answer) throw new Error(`${provider} returned ${res.ok ? 'an unreadable answer' : res.status}`);
  return answer;
}

/** The request itself, given up on after CAPTCHA_REQUEST_TIMEOUT_MS so a silent solver cannot hold a run. */
const post = (endpoint, body) =>
  fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(CAPTCHA_REQUEST_TIMEOUT_MS),
  });
