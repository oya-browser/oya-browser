/**
 * Reports each paying person's usage to Stripe's meters. It sends the running
 * total's growth since the last report, never an event per use. What is about
 * to be sent is recorded first, then its new total once Stripe has it: a crash
 * or a timeout in between resends that same event under the same idempotency
 * key, which Stripe takes once, instead of a larger one that would bill the
 * growth twice. shortcut: Stripe remembers a key for a day, so an event whose
 * answer was lost and is resent later than that could bill twice.
 *
 * ponytail: every replica reports; with more than one server replica, pick one
 * (a lease in the control store) before scaling the server out.
 */
import { createHash } from 'node:crypto';
import { IDENTIFIER_CHARS, METERS, REPORTABLE, type Meter } from './constants.ts';
import type { CreditReader } from './adjustments.ts';
import { refusedForGood, type Stripe } from './stripe.ts';
import type { Subscription } from './repository.ts';

/** What reporting needs. */
export type ReporterDeps = CreditReader & {
  /** Every subscription. */
  all(): Promise<Subscription[]>;
  /** Records what has been reported for a person. */
  saveReported(userId: string, reported: Record<string, unknown>): Promise<void>;
  /** A person's billed usage from one ISO time to another. */
  usageSince(userId: string, since: string, until?: string): Promise<Record<string, number>>;
  /** Stripe. */
  stripe: Stripe;
};

/** What has been reported for one period of one subscription, and each meter's total sent. */
type Reported = Record<string, any> & {
  /** The period's start. */
  period: string;
  /** The subscription billed; absent on a record from before it was kept. */
  subscription?: string;
  /** The total being sent on each meter when this was saved, until Stripe is known to have it or refuse it. */
  pending?: Record<string, number>;
};

/** A meter's total already sent this period. */
const sentOf = (reported: Reported, meter: Meter) => Number(reported[meter.event]) || 0;

/** A record for the row's current period with nothing sent yet. */
const fresh = (row: Subscription): Reported => ({ period: row.period_start, subscription: row.stripe_subscription_id });

/**
 * Where reporting goes on from: the row's own record, or a fresh one when that record belongs to an
 * earlier subscription. Settling that one would bill the new subscription for what was used on Free
 * in between. A record that names no subscription is kept only for the period it is in.
 */
function startOf(row: Subscription): Reported {
  const { reported } = row;
  const own = reported?.subscription
    ? reported.subscription === row.stripe_subscription_id
    : reported?.period === row.period_start;
  return own && reported?.period ? { ...reported, subscription: row.stripe_subscription_id } : fresh(row);
}

/** A stable id for "this person's meter reached this total in this period". */
const identifier = (userId: string, meter: Meter, period: string, total: number) =>
  createHash('sha256').update(`${userId}:${meter.event}:${period}:${total}`).digest('hex').slice(0, IDENTIFIER_CHARS);

/** How Stripe's refusal of an event it already has reads: its docs do not say, so anything about the event's id counts. */
const ALREADY_SENT = /identifier|idempoten/i;

/** Says which usage did not go out and why: true when Stripe had it already, false when it refused it for good, null when it may have it. */
function notSent(e: Error, what: string) {
  console.error(`[billing] usage report failed: ${what}: ${e.message}`);
  return refusedForGood(e) ? ALREADY_SENT.test(e.message) : null;
}

/** Sends paying people's usage to Stripe. */
export class UsageReporter {
  /** What reporting reads and writes. */
  declare deps: ReporterDeps;

  /** Everything goes through `deps`. */
  constructor(deps: ReporterDeps) {
    this.deps = deps;
  }

  /** Reports everyone whose usage is billed, until `stopped`; one person's failure leaves the rest to go out. */
  async report(stopped = () => false) {
    const rows = (await this.deps.all()).filter(
      (r) => REPORTABLE.has(r.status) && r.stripe_customer_id && r.period_start,
    );
    for (const row of rows) {
      if (stopped()) return;
      await this.reportOne(row).catch((e) => console.error(`[billing] usage report failed: ${e.message}`));
    }
  }

  /** Settles a period that has just ended, then reports the current one. */
  async reportOne(row: Subscription) {
    const reported = startOf(row);
    const current = reported.period === row.period_start ? reported : await this.settle(row, reported);
    await this.reportPeriod(row, current, await this.deps.usageSince(row.user_id, row.period_start));
  }

  /** Sends what an ended period grew since its last report, then starts the new period from nothing. */
  async settle(row: Subscription, ended: Reported) {
    const used = await this.deps.usageSince(row.user_id, ended.period, row.period_start);
    const settled = await this.reportPeriod(row, ended, used);
    if (Object.keys(settled.pending ?? {}).length) throw new Error('an ended period is not all sent yet');
    const next = fresh(row);
    await this.deps.saveReported(row.user_id, next);
    return next;
  }

  /** Brings every meter up to the period's usage, one at a time; one that fails leaves the others to go out. */
  async reportPeriod(row: Subscription, reported: Reported, used: Record<string, number>) {
    const credits = (await this.deps.creditsFor?.(row.user_id, reported.period)) || {};
    let now = reported;
    for (const m of METERS) {
      const total = Math.max(0, Math.floor(((used[m.field] || 0) - (credits[m.field] || 0)) / m.per));
      now = await this.advance(row, now, m, total);
    }
    return now;
  }

  /** Finishes the event this meter was cut off at, then sends its growth to `total`, if any. */
  async advance(row: Subscription, reported: Reported, meter: Meter, total: number) {
    const cutOff = reported.pending?.[meter.event] ?? 0;
    const now = cutOff ? await this.send(row, reported, meter, cutOff) : reported;
    if (now.pending?.[meter.event] || total <= sentOf(now, meter)) return now;
    const marked = { ...now, pending: { ...now.pending, [meter.event]: total } };
    await this.deps.saveReported(row.user_id, marked);
    return this.send(row, marked, meter, total);
  }

  /** Sends one event and records how it went: sent, refused, or not known, which leaves it pending. */
  async send(row: Subscription, reported: Reported, meter: Meter, total: number): Promise<Reported> {
    const sent = total <= sentOf(reported, meter) || (await this.post(row, reported, meter, total));
    if (sent === null) return reported;
    const { [meter.event]: _done, ...others } = reported.pending ?? {};
    const { pending: _all, ...rest } = reported;
    const next = { ...rest, ...(sent && { [meter.event]: Math.max(total, sentOf(reported, meter)) }) } as Reported;
    if (Object.keys(others).length) next.pending = others;
    await this.deps.saveReported(row.user_id, next);
    return next;
  }

  /** Posts one event: true once Stripe has it, false when it refused it for good, null when that is not known. */
  async post(row: Subscription, reported: Reported, meter: Meter, total: number) {
    const value = total - sentOf(reported, meter);
    const id = identifier(row.user_id, meter, reported.period, total);
    const payload = { stripe_customer_id: row.stripe_customer_id, value };
    const event = { event_name: meter.event, identifier: id, payload };
    return this.deps.stripe.post('/billing/meter_events', event, id).then(
      () => true,
      (e) => notSent(e, `${value} on ${meter.event} for ${row.user_id}`),
    );
  }
}
