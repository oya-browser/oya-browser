/**
 * The numbers billing runs on: what each plan includes, the Stripe meters its
 * usage is reported to, and what a model's tokens cost. Overage prices and the
 * LLM markup are not here: they are the plan's graduated prices in Stripe, so
 * changing a price never needs a deploy.
 */
import { BYTES_PER_MIB, MS_PER_MINUTE, SECONDS_PER_HOUR } from '../../platform/constants.ts';

/** Seconds in a minute: cloud time is reported in minutes. */
export const SECONDS_PER_MINUTE = 60;

/** One plan's allowances. */
export type Plan = {
  /** Cloud browser time included per period, in seconds. */
  cloudSeconds: number;
  /** Residential proxy traffic included per period, in bytes. */
  proxyBytes: number;
  /** Cloud browsers a person may run at once. */
  concurrent: number;
  /** Agent steps included per period. */
  steps: number;
  /** The hosted model's cost included per period, in micro-USD. */
  llmMicroUsd: number;
  /** CAPTCHA solves on Oya's own solver, for a person with no solver key: per period on a paid plan, for life on Free. */
  captchaSolves: number;
  /** Whether usage past the allowances is billed (true) or refused (false). */
  overage: boolean;
  /** Whether each payment also issues a self-hosted license, for as many browsers as `concurrent`. */
  license: boolean;
};

/** MiB in a GiB, which is what "GB" means on the pricing page. */
const MIB_PER_GIB = 1024;
/** Bytes in a GiB. */
const GIB = BYTES_PER_MIB * MIB_PER_GIB;
/** Included cloud hours on Starter, and on Developer before it. */
const STARTER_HOURS = 100;
/** Included cloud hours on Growth, and on Startup before it. */
const GROWTH_HOURS = 500;
/** Included proxy GiB on Growth, and on Startup before it. */
const GROWTH_PROXY_GIB = 5;

/** What Starter includes in a period; Developer, which it replaced, includes the same. */
const STARTER_USAGE = {
  ...{ cloudSeconds: STARTER_HOURS * SECONDS_PER_HOUR, proxyBytes: GIB, steps: 5_000 },
  ...{ llmMicroUsd: 0, overage: true, captchaSolves: 500 },
};
/** What Growth includes in a period; Startup, which it replaced, includes the same. */
const GROWTH_USAGE = {
  ...{ cloudSeconds: GROWTH_HOURS * SECONDS_PER_HOUR, proxyBytes: GROWTH_PROXY_GIB * GIB, steps: 50_000 },
  ...{ llmMicroUsd: 0, overage: true, captchaSolves: 5_000 },
};

/** Agent steps a day a key nobody has claimed yet may run on Oya Cloud: a taste, then a free account. */
export const DEFAULT_TRIAL_AGENT_STEPS = 50;
/** The same, as OYA_TRIAL_AGENT_STEPS sets it. */
export const TRIAL_AGENT_STEPS = Number(process.env.OYA_TRIAL_AGENT_STEPS) || DEFAULT_TRIAL_AGENT_STEPS;
/** The window the trial's steps are counted over. */
export const TRIAL_WINDOW_HOURS = 24;

/** Minutes a day a Free person's agent runs may spend on Oya's own model before they need their own key. */
export const DEFAULT_FREE_HOSTED_MINUTES = 30;
/** The same, as OYA_FREE_HOSTED_MINUTES sets it. */
export const FREE_HOSTED_MINUTES = Number(process.env.OYA_FREE_HOSTED_MINUTES) || DEFAULT_FREE_HOSTED_MINUTES;
/** The window the free minutes are counted over: they come back this long after they were used. */
export const FREE_HOSTED_WINDOW_HOURS = 24;
/** The usage counter the free minutes are counted from, in seconds. It is a limit, not a price, so it is no meter. */
export const HOSTED_SECONDS = 'hosted_llm_seconds';
/** Free's hosted model cost a period, in micro-USD: a backstop the daily minutes reach first, about five dollars. */
const FREE_LLM_MICRO_USD = 5_000_000;

/** Every plan by name. Free is what anyone without a paid subscription is on. */
export const PLANS = {
  free: {
    cloudSeconds: SECONDS_PER_HOUR,
    proxyBytes: 0,
    concurrent: 1,
    steps: 500,
    llmMicroUsd: FREE_LLM_MICRO_USD,
    captchaSolves: 10,
    overage: false,
    license: false,
  },
  starter: { ...STARTER_USAGE, concurrent: 50, license: true },
  growth: { ...GROWTH_USAGE, concurrent: 250, license: true },
  // No longer sold: the people already on them keep their price, their limits and their terms.
  developer: { ...STARTER_USAGE, concurrent: 25, license: false },
  startup: { ...GROWTH_USAGE, concurrent: 100, license: false },
} satisfies Record<string, Plan>;

/** A plan's name. */
export type PlanName = keyof typeof PLANS;

/** Every paid plan a subscription may be on, those no longer sold included. */
export const PAID_PLANS: PlanName[] = ['starter', 'growth', 'developer', 'startup'];

/** The plans a person can subscribe to now. */
export const PLANS_ON_SALE: PlanName[] = ['starter', 'growth'];

/** Subscription statuses that keep a paid plan's allowances. */
export const PAYING = new Set(['active', 'trialing']);
/** Statuses whose usage is still reported: past_due is paying late, not gone. */
export const REPORTABLE = new Set(['active', 'trialing', 'past_due']);

/** A reported usage quantity: the usage counter it comes from, the Stripe meter, and the unit it is sent in. */
export type Meter = {
  /** The usage counter summed for the period. */
  field: string;
  /** The Stripe meter's event name. */
  event: string;
  /** The counter's units per reported unit. */
  per: number;
};

/** What is reported to Stripe; the plan's prices there turn it into money. Each event must name a meter Stripe has: it refuses any other. */
export const METERS: Meter[] = [
  { field: 'cloud_seconds', event: 'oya_cloud_minutes', per: SECONDS_PER_MINUTE },
  { field: 'residential_proxy_bytes', event: 'oya_proxy_mb', per: BYTES_PER_MIB },
  { field: 'hosted_llm_microusd', event: 'oya_llm_microusd', per: 1 },
  { field: 'agent_steps', event: 'oya_agent_steps', per: 1 },
];

/** What a model's tokens cost, in micro-USD per token. */
export type TokenPrice = {
  /** Per token read. */
  input: number;
  /** Per token written. */
  output: number;
};

/** When Gemini 3.8 Flash's launch price ends and its list price, twice that, starts. */
const GEMINI_LIST_PRICE_FROM = Date.parse('2027-01-01T00:00:00Z');

/** What the hosted models cost. */
export const MODEL_PRICES: Record<string, TokenPrice> = {
  'gpt-4o-mini': { input: 0.15, output: 0.6 },
  'gpt-4.1-mini': { input: 0.4, output: 1.6 },
  'gpt-4.1': { input: 2, output: 8 },
  'gpt-4o': { input: 2.5, output: 10 },
  get 'gemini-3.8-flash'() {
    return Date.now() < GEMINI_LIST_PRICE_FROM ? { input: 0.75, output: 3.75 } : { input: 1.5, output: 7.5 };
  },
};

/** A model not in the table: the hosted key refuses to run one, so this only prices a call already made. */
export const UNKNOWN_MODEL_PRICE: TokenPrice = MODEL_PRICES['gpt-4o'];

/** Minutes between usage reports to Stripe. */
const REPORT_MINUTES = 5;
/** How often usage is reported to Stripe. */
export const REPORT_INTERVAL_MS = REPORT_MINUTES * MS_PER_MINUTE;
/** How old a webhook's signed timestamp may be, in seconds, before it reads as a replay. */
export const WEBHOOK_TOLERANCE_S = 300;
/** Stripe's API. */
export const STRIPE_API = 'https://api.stripe.com/v1';
/** The Stripe API version every call is pinned to; the webhook endpoint must be set to the same one. */
export const STRIPE_VERSION = '2025-03-31.basil';
/** Where in the console a person manages their plan. */
export const BILLING_PATH = '/dashboard/billing';
/** How Checkout looks: Oya's name, icon and colors, whatever else shares the Stripe account. */
export const CHECKOUT_BRANDING = {
  display_name: 'Oya Browser',
  icon: { type: 'url', url: 'https://oyabrowser.com/apple-icon.png' },
  background_color: '#0c0c0a',
  button_color: '#157a13',
  border_style: 'rounded',
};
/** Invoices the billing page lists. */
export const INVOICES_SHOWN = 24;
/** Characters of a hashed meter-event identifier: Stripe allows up to 100. */
export const IDENTIFIER_CHARS = 40;
/** Characters of an ISO time up to its hour: 2026-03-10T14. */
export const HOUR_CHARS = 13;
/** Minutes an admitted cloud browser holds its place before it connects: a sandbox dials in within about 90 s. */
const RESERVATION_MINUTES = 3;
/** How long an admitted cloud browser holds its place. */
export const RESERVATION_MS = RESERVATION_MINUTES * MS_PER_MINUTE;
/** Payment events remembered, so a retried delivery is not announced twice. */
export const TOLD_MAX = 1_000;
/** The metadata `kind` that marks a Stripe subscription as a self-hosted license, not a hosted plan. */
export const LICENSE_KIND = 'self_hosted_license';
/** Days a self-hosted key outlives its paid period: Stripe's payment retries, and time to swap in the renewal's key. */
const LICENSE_GRACE_DAYS = 14;
/** Hours in a day. */
const HOURS_PER_DAY = 24;
/** The grace, in seconds, as Stripe's periods are counted. */
export const LICENSE_GRACE_S = LICENSE_GRACE_DAYS * HOURS_PER_DAY * SECONDS_PER_HOUR;
/** Subscription statuses that are over for good: with one of these, or none, a person may subscribe. */
export const ENDED = new Set(['canceled', 'incomplete_expired']);
/** Subscription statuses from before the first payment went through. */
export const UNPAID = new Set(['incomplete', 'incomplete_expired']);
/** Starts `created_by` on a license a plan's payment issued, before the plan's name. */
export const PLAN_LICENSE = 'plan:';
