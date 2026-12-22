/**
 * Subscribing and managing a plan, through Stripe's own pages: Checkout to
 * subscribe, the Customer Portal to change card, plan or cancel. Stripe tells
 * the server what changed by webhook, and that is the only way a plan changes
 * here. Admin access overrides are stored separately from the paid subscription.
 */
import { HttpError, invalid, notFound } from '../../platform/errors.ts';
import { Status } from '../../platform/http-status.ts';
import { MS_PER_SECOND } from '../../platform/constants.ts';
import { FOUNDERS_CALL } from '../../platform/license/index.ts';
import { portalConfiguration, pricesFor, planOfPrice } from './config.ts';
import { CHECKOUT_BRANDING, ENDED, LICENSE_KIND, PLANS_ON_SALE, UNPAID, type PlanName } from './constants.ts';
import { includedFor, type CreditReader } from './adjustments.ts';
import { standingOf, type Standing } from './standing.ts';
import type { Stripe } from './stripe.ts';
import type { Subscription } from './repository.ts';

/** What subscribing needs. */
export type SubscriptionDeps = CreditReader & {
  /** A person's subscription row. */
  find(userId: string): Promise<Subscription | null>;
  /** Writes what Stripe says of a person's subscription. */
  saveStripe(userId: string, columns: Record<string, unknown>): Promise<void>;
  /** A person's billed usage since an ISO time. */
  usageSince(userId: string, since: string): Promise<Record<string, number>>;
  /** Stripe. */
  stripe: Stripe;
  /** Where Checkout and the Portal send the person back to. */
  returnUrl(): string;
  /** The time, in ms. */
  now(): number;
};

/** A Stripe subscription object, as far as it is read here. */
type StripeSubscription = Record<string, any>;

/** A Stripe timestamp (seconds) as an ISO time, or null. */
const iso = (seconds: unknown) => (Number(seconds) ? new Date(Number(seconds) * MS_PER_SECOND).toISOString() : null);

/** The plan a subscription is for: the one whose base price is among its items. */
function planOf(sub: StripeSubscription): PlanName {
  const prices: string[] = (sub.items?.data || []).map((i) => i.price?.id);
  return prices.map(planOfPrice).find((p) => p !== 'free') || 'free';
}

/** The subscription's current period: on its items from API 2025-03-31, on itself before. */
function periodOf(sub: StripeSubscription) {
  const item = (sub.items?.data || []).find((i) => i.current_period_start) || {};
  const start = item.current_period_start ?? sub.current_period_start;
  return { period_start: iso(start), period_end: iso(item.current_period_end ?? sub.current_period_end) };
}

/** The row's columns as Stripe has them; an ended subscription is Free and canceled. */
const fromStripe = (sub: StripeSubscription, ended: boolean) => ({
  ...{ stripe_customer_id: sub.customer, stripe_subscription_id: sub.id },
  ...{ plan: ended ? 'free' : planOf(sub), status: ended ? 'canceled' : sub.status, ...periodOf(sub) },
});

/** Checkout's line items: the base price once, the metered prices with no quantity (usage decides it). */
const lineItems = (prices: string[]) => prices.map((price, i) => (i === 0 ? { price, quantity: 1 } : { price }));

/** Whether the person has no subscription they pay for, so a new one would not charge them twice; one whose first payment never went through does not count. */
const canSubscribe = (row: Subscription | null) =>
  !row?.stripe_subscription_id || ENDED.has(String(row.status)) || UNPAID.has(String(row.status));

/** The 409 for a second subscription beside a live one: a founder moves the one they have. */
const alreadySubscribed = () =>
  new HttpError(
    Status.CONFLICT,
    `You already have a plan. To change it, book a time with the founders: ${FOUNDERS_CALL}`,
    { code: 'plan_exists', contact: FOUNDERS_CALL },
  );

/** Checkout's parameters for a plan. Paid, the person lands on their new license key; not paid, on the billing page. */
const purchase = (userId: string, customer: string | undefined, prices: string[], back: string) => ({
  ...{ mode: 'subscription', line_items: lineItems(prices), client_reference_id: userId, customer },
  ...{ subscription_data: { metadata: { user_id: userId } } },
  ...{ success_url: `${back}?license=paid#self-hosted`, cancel_url: back },
});

/** A plan on sale's Stripe prices, or the 400 or 503 that says it cannot be bought. */
function pricesOnSale(plan: string) {
  if (!PLANS_ON_SALE.includes(plan as PlanName)) throw invalid('plan', PLANS_ON_SALE.join(' or '), plan);
  const prices = pricesFor(plan as PlanName);
  if (!prices.length) throw new HttpError(Status.UNAVAILABLE, `The ${plan} plan is not on sale yet.`);
  return prices;
}

/** A Stripe event, as far as it is read here. */
export type StripeEvent = {
  /** What happened, such as customer.subscription.updated. */
  type: string;
  /** When Stripe made the event, in seconds: events can arrive out of order. */
  created?: number;
  /** What it happened to. */
  data?: {
    /** The subscription. */
    object?: StripeSubscription;
  };
};

/** A person's plan in Stripe, and the webhook that keeps it in step. */
export class Subscriptions {
  /** What subscribing reads and writes. */
  declare deps: SubscriptionDeps;
  /** Each person's latest sync, which the next one waits for. shortcut: per process, a database lock if hosting runs several replicas. */
  syncing = new Map<string, Promise<void>>();

  /** Everything goes through `deps`. */
  constructor(deps: SubscriptionDeps) {
    this.deps = deps;
  }

  /** A Checkout page for `plan`, which the person is sent to; refused while another subscription is live. */
  async checkout(userId: string, plan: string) {
    const prices = pricesOnSale(plan);
    const row = await this.deps.find(userId);
    if (!canSubscribe(row)) throw alreadySubscribed();
    const customer = row?.stripe_customer_id || undefined;
    const session = await this.openCheckout(purchase(userId, customer, prices, this.deps.returnUrl()));
    return { url: session.url };
  }

  /** Opens Checkout in Oya's look; should Stripe refuse the look, the page still opens, plain. */
  openCheckout(params: Record<string, unknown>) {
    const branded = { ...params, branding_settings: CHECKOUT_BRANDING };
    return this.deps.stripe
      .post('/checkout/sessions', branded)
      .catch((e) =>
        /branding/i.test(e.message) ? this.deps.stripe.post('/checkout/sessions', params) : Promise.reject(e),
      );
  }

  /** A Customer Portal page, where the person changes card, sees invoices or cancels: Oya's own portal where one is set. */
  async portal(userId: string) {
    const customer = (await this.deps.find(userId))?.stripe_customer_id;
    if (!customer) throw notFound('Subscription');
    const params = { customer, configuration: portalConfiguration(), return_url: this.deps.returnUrl() };
    const session = await this.deps.stripe.post('/billing_portal/sessions', params);
    return { url: session.url };
  }

  /** The person's plan, its allowances and what they used this period, for the console. */
  async summary(userId: string) {
    const row = await this.deps.find(userId);
    const standing = standingOf(userId, row, this.deps.now());
    const { since } = standing;
    const included = includedFor(standing, await this.deps.creditsFor?.(userId, since));
    const used = await this.deps.usageSince(userId, since);
    return { ...summaryFields(standing, row), included, used };
  }

  /** The person's plan name alone: one row read, for places that only name the plan. */
  async plan(userId: string) {
    return standingOf(userId, await this.deps.find(userId), this.deps.now()).plan;
  }

  /** Applies a verified webhook event; events billing does not follow are ignored. */
  async applyEvent(event: StripeEvent) {
    const sub = event.data?.object;
    if (!sub || !Object.hasOwn(FOLLOWED, event.type)) return;
    await this.sync(sub, FOLLOWED[event.type], Number(event.created) || 0);
  }

  /** Syncs one event after another for a person: Stripe sends several at once, and two reads before a write lose one. */
  async sync(sub: StripeSubscription, ended: boolean, eventAt: number) {
    const userId = String(sub.metadata?.user_id);
    const turn = (this.syncing.get(userId) ?? Promise.resolve())
      .catch(() => {})
      .then(() => this.syncNow(sub, ended, eventAt));
    this.syncing.set(userId, turn);
    return turn.finally(() => this.syncing.get(userId) === turn && this.syncing.delete(userId));
  }

  /** Writes what Stripe says of a plan subscription to its person's row, unless the row already knows better; a self-hosted license is not a plan. */
  async syncNow(sub: StripeSubscription, ended: boolean, eventAt: number) {
    const userId = sub.metadata?.user_id;
    if (!userId || sub.metadata?.kind === LICENSE_KIND) return;
    const row = await this.deps.find(userId);
    if (notOurs(row, sub)) return;
    const known = superseded(row, sub, ended, eventAt);
    if (!ended) warnIfSecond(row, sub, known);
    if (known) return;
    await this.deps.saveStripe(userId, { ...fromStripe(sub, ended), stripe_event_at: eventAt });
  }
}

/**
 * Whether a subscription is another product's on the shared Stripe account: no price of Oya's, and not the one on
 * the row. It is said, because a deal set up by hand on a price the settings do not name looks the same.
 */
function notOurs(row: Subscription | null, sub: StripeSubscription) {
  if (planOf(sub) !== 'free' || row?.stripe_subscription_id === sub.id) return false;
  console.warn(`[billing] ignored ${sub.id}: none of its prices is a plan's`);
  return true;
}

/** Two Checkout pages opened at once can both be paid. The one to cancel is the one that is not the plan (`sub`, when it was `ignored`): ending the other would drop them to Free. */
function warnIfSecond(row: Subscription | null, sub: StripeSubscription, ignored: boolean) {
  const held = row?.stripe_subscription_id;
  if (canSubscribe(row) || held === sub.id || ENDED.has(String(sub.status)) || UNPAID.has(String(sub.status))) return;
  const [extra, plan] = ignored ? [sub.id, held] : [held, sub.id];
  console.warn(`[billing] a second live subscription: cancel and refund ${extra}; ${plan} is the plan`);
}

/**
 * Whether an event says less than the row already knows: an older event about
 * the same subscription, or the end of a subscription the person has since
 * replaced with another. What ended is over for good, and a subscription starts incomplete and never goes back
 * to it, so that is always the older event, even when both are dated the same second.
 */
function superseded(row: Subscription | null, sub: StripeSubscription, ended: boolean, eventAt: number) {
  if (!row?.stripe_subscription_id) return false;
  if (row.stripe_subscription_id !== sub.id) return ended || lesser(row, sub);
  if (row.status === 'canceled') return true;
  if (sub.status === 'incomplete' && row.status !== 'incomplete') return true;
  return Number(row.stripe_event_at) > eventAt;
}

/** Whether another subscription does not displace the live one on the row: it is unpaid, or was made before this one's period. */
const lesser = (row: Subscription, sub: StripeSubscription) =>
  !canSubscribe(row) && (UNPAID.has(sub.status) || Number(sub.created) * MS_PER_SECOND < Date.parse(row.period_start));

/** The subscription events billing follows, and whether each ends the subscription. */
const FOLLOWED: Record<string, boolean> = {
  'customer.subscription.created': false,
  'customer.subscription.updated': false,
  'customer.subscription.deleted': true,
};

/** Common summary fields keep payment management separate from complimentary access. */
function summaryFields(standing: Standing, row: Subscription | null) {
  const { plan, status, since } = standing;
  return {
    ...{ enabled: true, plan, status, since },
    // Free renews nothing, though the row of a canceled or never paid subscription still has its period's end.
    until: plan === 'free' ? null : (row?.period_end ?? null),
    canManage: Boolean(row?.stripe_customer_id),
    canSubscribe: canSubscribe(row),
  };
}
