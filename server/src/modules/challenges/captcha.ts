/**
 * CAPTCHA detection and solving.
 *
 * One API regardless of who does the work. Hosted providers (Anchor,
 * Browserbase, Steel) solve natively, so for those the job is to notice and
 * report rather than solve twice. For Oya Cloud, self-hosted and plain CDP
 * there is no native solver, so an external one is used.
 *
 * The result always says which path ran. A silent failure that leaves an agent
 * stuck in a loop is worse than a clear "not solved".
 */

import { metrics } from '../../platform/metrics.ts';
import { DETECT_JS, applyTokenJS } from './captcha-page.ts';
import { whenReady } from './page-ready.ts';
import { isConfigured, solveExternally, NO_HCAPTCHA_CODE, NOT_THE_SOLVER, TIMED_OUT } from './captcha-solver.ts';

export { DETECT_JS, applyTokenJS } from './captcha-page.ts';
export { isConfigured, solveExternally } from './captcha-solver.ts';

/** Why a provider-solved challenge is left alone. */
const PROVIDER_NOTE = 'This provider solves natively; poll for the challenge to clear.';
/** What to do when nothing can solve a challenge. */
const NO_SOLVER =
  "No CAPTCHA solver configured. Choose a solver and add its key in Settings > Verification, or call oya.config.set({ captcha_solver: 'capsolver' or '2captcha', captcha_api_key: '...' }). " +
  'Self-hosting: set OYA_CAPTCHA_API_KEY on the server. A provider that solves CAPTCHAs natively needs neither.';

/**
 * A lent solve: `take` holds one of the account's free solves, false once none are left, and `settle`
 * releases it, counting it when the solver was paid. Passed in so this module knows nothing of accounts.
 */
export type FreeSolves = {
  /** How many the account's plan includes. */
  limit: number;
  /** True when they come back each billing period, false when they are for life. */
  period: boolean;
  /** Holds one free solve; false when the account has used them all. */
  take(): boolean;
  /** Releases the held solve; `billed` when the solver returned a token. */
  settle(billed: boolean): void;
};

/** Where a person adds a solver key of their own. */
const ADD_KEY = 'Add your own solver API key in Settings > Verification.';
/** What a person is told once their plan's solves are gone: for life on Free, until the next period on a paid plan. */
const usedUp = ({ limit, period }: FreeSolves) =>
  period
    ? `Your plan's ${limit.toLocaleString('en-US')} CAPTCHA solves for this billing period are used. ${ADD_KEY}`
    : `Your ${limit} free solves are used. ${ADD_KEY}`;
/** A lent solve that failed at the lender's solver: never its name, its balance or its key. */
const FREE_UNAVAILABLE =
  'Free solves are unavailable right now. Add your own solver API key in Settings > Verification.';
/** A lent solve of the one challenge the lent solver does not do. */
const FREE_NO_HCAPTCHA = 'Free solves do not cover hCaptcha. Add a CapSolver API key in Settings > Verification.';

/**
 * Detect and, if asked, solve. `evaluate` runs a script in the page.
 * @returns {{ present, type, solved, method: 'provider'|'solver'|'none', error? }}
 */
export async function handle(evaluate, options: HandleOptions = {}) {
  const { solve = true, providerSolves = false, env = process.env, free } = options;
  // A challenge on a page that has not finished loading is still a challenge;
  // reading too early is how a run walks past one and loops on the form behind it.
  const found = await whenReady(evaluate, DETECT_JS);
  if (!found?.present) return { present: false, solved: false, method: 'none' };
  metrics.captchaSeen.inc({ type: found.type });
  // A provider that solves natively will clear it on its own; solving again
  // would pay twice and can race its own attempt.
  if (providerSolves) return { ...found, solved: false, method: 'provider', note: PROVIDER_NOTE };
  if (!solve) return { ...found, solved: false, method: 'none' };
  return solveIfAble(evaluate, found, env, free);
}

/** Solves when a solver is set and, for a lent solve, one is left; says which is missing otherwise. */
function solveIfAble(evaluate, found, env, free?: FreeSolves) {
  if (!isConfigured(env)) return { ...found, solved: false, method: 'none', error: NO_SOLVER };
  if (free && !free.take()) return { ...found, solved: false, method: 'none', error: usedUp(free) };
  return solveAndApply(evaluate, found, env, free);
}

/** How a challenge is handled. */
type HandleOptions = {
  /** False to detect only. */
  solve?: boolean;
  /** True when the browser's provider solves natively. */
  providerSolves?: boolean;
  /** The environment naming the solver and its key. */
  env?: NodeJS.ProcessEnv;
  /** Present when the solve is lent by the operator. */
  free?: FreeSolves;
};

/**
 * A lent solve's failure as its borrower should read it: a page problem in its own words, and
 * anything about the lender's solver account without its name, key or balance.
 */
function lentFailure(err) {
  if (err.code === NOT_THE_SOLVER || err.code === TIMED_OUT) return err;
  return new Error(err.code === NO_HCAPTCHA_CODE ? FREE_NO_HCAPTCHA : FREE_UNAVAILABLE);
}

/** The solver's token, with a lent solve settled either way and its failure reworded. */
async function token(found, env, free?: FreeSolves) {
  try {
    const solved = await solveExternally(found.type, found.sitekey, found.url, env);
    free?.settle(true);
    return solved.token;
  } catch (err) {
    // A solve that timed out here is counted: the solver may still finish and charge, and uncounted it could be repeated without end.
    free?.settle(err.code === TIMED_OUT);
    throw free ? lentFailure(err) : err;
  }
}

/** Solves externally and places the token; a failure is reported, not thrown. */
async function solveAndApply(evaluate, found, env, free?: FreeSolves) {
  try {
    const result = await evaluate(applyTokenJS(found.type, await token(found, env, free)));
    return applied(found, !!result?.placed);
  } catch (err) {
    metrics.captchaSolved.inc({ type: found.type, outcome: 'error' });
    return { ...found, solved: false, method: 'solver', error: err.message };
  }
}

/** Counts and reports a solve, which only counts as solved when a field took the token. */
function applied(found, placed) {
  metrics.captchaSolved.inc({ type: found.type, outcome: placed ? 'ok' : 'unplaced' });
  return {
    ...found,
    solved: placed,
    method: 'solver',
    ...(placed ? {} : { error: 'Solved, but no field accepted the token' }),
  };
}
