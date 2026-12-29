/**
 * The CAPTCHA solves the hosted deployment lends an account that has no solver key of its own, as
 * many as its plan includes: Free's once for life, a paid plan's every billing period.
 *
 * The count belongs to the person, not the API key: counted per key, a new key would mint more.
 * It is kept in the settings store under a row of the person's own, so it survives a restart. Free's
 * count and a period's are kept apart, so paying does not spend, and leaving does not refill, Free's.
 */
import { getKeyOwner } from '../auth/service.ts';
import { hosted, PLANS, standingOf, findSubscription } from '../billing/index.ts';
import type { FreeSolves } from '../challenges/captcha.ts';
import { CAPTCHA_FIELDS } from './constants.ts';
import { captchaEnvFor } from './service.ts';
import { store, writeField } from './store.ts';

/** The setting a Free person's solves are counted under, for life. */
const LIFETIME = 'free_solves';
/** The setting a paid period's solves are counted under, as "<period start>|<count>". */
const PERIOD = 'plan_solves';
/** Splits the period count from the period it belongs to. */
const SPLIT = '|';
/** Solves granted and not yet settled, by person: what keeps two at once from both taking the last one. */
const pending = new Map<string, number>();

/** What a person's plan lends: how many, and since when they count ('' for Free's lifetime count). */
type Allowance = {
  /** Solves the plan includes. */
  limit: number;
  /** The paid period's start, or '' on Free. */
  since: string;
};

/** The settings row that is the person's own rather than one of their keys'. */
const rowOf = (userId: string) => `u:${userId}`;
/** The period a person's stored paid count belongs to, and the count. */
const periodCount = (userId: string) => String(store.get(rowOf(userId))?.[PERIOD] || SPLIT).split(SPLIT);

/**
 * How many solves count against this allowance: Free's for life, a paid plan's since its period
 * began. A count stored under a later start still counts: a period's start can move back, as when a
 * subscription ends under a comped plan, and reading that as zero would lend without limit.
 */
function used(userId: string, { since }: Allowance) {
  if (!since) return Number(store.get(rowOf(userId))?.[LIFETIME]) || 0;
  const [period, count] = periodCount(userId);
  return period >= since ? Number(count) || 0 : 0;
}

/** Free's allowance: counted for life. */
const freeAllowance = (): Allowance => ({ limit: PLANS.free.captchaSolves, since: '' });

/** What the person's plan includes, read from their subscription. */
async function planAllowance(userId: string): Promise<Allowance> {
  const standing = standingOf(userId, await findSubscription(userId), Date.now());
  if (standing.plan === 'free') return freeAllowance();
  return { limit: PLANS[standing.plan].captchaSolves, since: standing.since };
}

/**
 * What the person's plan lends. A paying or late subscription keeps its plan's solves for its
 * period; anyone else has Free's, for life, and so does anyone whose plan cannot be read.
 */
function allowance(userId: string): Promise<Allowance> {
  return planAllowance(userId).catch((e) => {
    console.error('[free-solves] plan lookup failed, lending the Free allowance:', e.message);
    return freeAllowance();
  });
}

/** Holds one solve for this person; false once their allowance has none left. */
function take(userId: string, plan: Allowance) {
  const held = pending.get(userId) || 0;
  if (used(userId, plan) + held >= plan.limit) return false;
  pending.set(userId, held + 1);
  return true;
}

/** Counts one billed solve where the allowance keeps its count: under the later period when a newer one has begun. */
function count(userId: string, plan: Allowance) {
  const next = used(userId, plan) + 1;
  if (!plan.since) return writeField(rowOf(userId), LIFETIME, String(next));
  const [period] = periodCount(userId);
  return writeField(rowOf(userId), PERIOD, `${period > plan.since ? period : plan.since}${SPLIT}${next}`);
}

/** Releases a held solve, and counts it when the solver returned a token, which is what it bills. */
function settle(userId: string, plan: Allowance, billed: boolean) {
  const held = (pending.get(userId) || 1) - 1;
  if (held) pending.set(userId, held);
  else pending.delete(userId);
  if (billed) count(userId, plan).catch((e) => console.error('[free-solves] save failed:', e.message));
}

/** One person's solves under their plan, as the solve path uses them. */
function lender(userId: string, plan: Allowance): FreeSolves {
  /** Holds one. */
  const takeOne = () => take(userId, plan);
  /** Releases it. */
  const settleOne = (billed: boolean) => settle(userId, plan, billed);
  return { limit: plan.limit, period: !!plan.since, take: takeOne, settle: settleOne };
}

/** Who a keyless hosted solve is lent to: the key's owner, or nobody when it has none or the lookup fails. */
async function borrower(apiKey, env) {
  const name = CAPTCHA_FIELDS.captcha_api_key;
  if (!hosted() || env[name] || !process.env[name]) return null;
  return getKeyOwner(apiKey).catch(() => null);
}

/** The operator's solver key and solver, as a pair, laid over an environment. */
function lent(env) {
  const out = { ...env };
  for (const name of Object.values(CAPTCHA_FIELDS)) {
    if (process.env[name]) out[name] = process.env[name];
    else delete out[name];
  }
  return out;
}

/** What a solve runs with. */
type LentSolver = {
  /** The environment naming the solver and its key. */
  env: NodeJS.ProcessEnv;
  /** Present when the solve is one of the account's free ones. */
  free?: FreeSolves;
};

/**
 * What a CAPTCHA on this key's browser is solved with. On the hosted deployment an account with no
 * solver key borrows the operator's for a fixed number of solves, on any browser; `free` is how the
 * solve asks for one and reports whether it was billed. An account's own key is never counted.
 */
export async function captchaFor(apiKey): Promise<LentSolver> {
  const env = captchaEnvFor(apiKey);
  const userId = await borrower(apiKey, env);
  if (!userId) return { env };
  return { env: lent(env), free: lender(userId, await allowance(userId)) };
}

/** Forgets solves in flight, for tests. */
export const resetFreeSolves = () => pending.clear();
