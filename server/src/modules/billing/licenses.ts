/**
 * Self-hosted licenses paid for through Stripe. A plan that includes one gets a
 * key with every payment, good for the period paid plus a grace, shown on the
 * console's billing page. Licenses sold by the browser are closed to new
 * buyers; the people who hold one keep renewing it on the same terms.
 */
import { notFound } from '../../platform/errors.ts';
import type { Minted } from '../../platform/license/index.ts';
import { licenseIntervalOf, planOfPrice, portalConfiguration } from './config.ts';
import { LICENSE_GRACE_S, PLAN_LICENSE, PLANS } from './constants.ts';
import {
  detailsOf,
  includedLine,
  isLicense,
  iso,
  licenseLine,
  priceOfLine,
  type StripeObject,
} from './license-invoice.ts';
import type { LicenseRow } from './license-repository.ts';
import { revokeForEvent, revokeSubscription } from './license-revocation.ts';
import type { StripeEvent } from './subscriptions.ts';
import type { Stripe } from './stripe.ts';

/** What selling licenses needs. */
export type LicenseDeps = {
  /** Stripe. */
  stripe: Stripe;
  /** Signs a license (platform/license mint). */
  mint(request: Record<string, unknown>): Minted;
  /** Seals a key at rest under a scope. */
  seal(scope: string, value: string): string;
  /** Opens a sealed key. */
  open(scope: string, sealed: string): string;
  /** The license issued for an invoice, or null. */
  byInvoice(invoiceId: string): Promise<LicenseRow | null>;
  /** A person's live licenses, newest first. */
  forUser(userId: string): Promise<LicenseRow[]>;
  /** Stores a license. */
  insert(row: LicenseRow): Promise<void>;
  /** Whether a license under a subscription was revoked. */
  revokedUnder(subscriptionId: string): Promise<boolean>;
  /** Revokes the live licenses under a subscription; answers how many. */
  revokeUnder(subscriptionId: string, at: string): Promise<number>;
  /** Revokes the license issued for one invoice; answers how many. */
  revokeInvoice(invoiceId: string, at: string): Promise<number>;
  /** The billing page, where the Portal sends the person back. */
  returnUrl(): string;
  /** The time, in ms. */
  now(): number;
};

/** The seal scope for a person's keys: a key sealed for one person never opens for another. */
const scopeOf = (userId: string) => `license:${userId}`;

/** Whether a license came with a plan rather than being sold by the browser. */
const cameWithPlan = (row: LicenseRow) => String(row.created_by).startsWith(PLAN_LICENSE);
/** The plan the newest of a person's included licenses came with. */
const planNameOf = (rows: LicenseRow[]) => rows.find(cameWithPlan)?.created_by.slice(PLAN_LICENSE.length);
/** Whether a license was sold by the browser. */
const soldByBrowser = (row: LicenseRow) => !cameWithPlan(row);

/** A subscription's current period end, in seconds: on its items from API 2025-03-31, on itself before. */
const periodEndOf = (sub: StripeObject) => sub.items?.data?.[0]?.current_period_end ?? sub.current_period_end;

/** Issuing self-hosted keys as invoices are paid, and showing them to their buyer. */
export class LicenseSales {
  /** What selling reads and writes. */
  declare deps: LicenseDeps;

  /** Everything goes through `deps`. */
  constructor(deps: LicenseDeps) {
    this.deps = deps;
  }

  /** Issues a key for a paid invoice that buys a license, or revokes the keys a refund or dispute took back. */
  async applyEvent(event: StripeEvent) {
    const invoice = event.data?.object;
    if (event.type !== 'invoice.paid') return revokeForEvent(event, this.deps);
    if (!invoice) return;
    if (!isLicense(invoice)) return this.issueIncluded(invoice);
    const line = licenseLine(invoice);
    if (!line) return warn(`license invoice ${invoice.id} has no current license price; no key issued`);
    if (await this.deps.byInvoice(invoice.id)) return;
    await this.issueUnlessRevoked(invoice, line);
  }

  /** Issues the key a plan's payment includes, once; an invoice for anything else is ignored. */
  async issueIncluded(invoice: StripeObject) {
    const line = await includedLine(this.deps.stripe, invoice);
    if (!line || (await this.deps.byInvoice(invoice.id))) return;
    const plan = planOfPrice(priceOfLine(line));
    const row = this.issue(invoice, line, PLANS[plan].concurrent);
    await this.deps.insert({ ...row, created_by: `${PLAN_LICENSE}${plan}` });
  }

  /** Issues the key, unless the subscription had a key revoked (refund, dispute or admin): then no key, and its billing is stopped. */
  async issueUnlessRevoked(invoice: StripeObject, line: StripeObject) {
    const { subscription } = detailsOf(invoice);
    if (!(await this.deps.revokedUnder(subscription)))
      return this.deps.insert(this.issue(invoice, line, line.quantity));
    await revokeSubscription(
      this.deps,
      subscription,
      `invoice ${invoice.id} paid on a revoked subscription, refund it by hand`,
    );
  }

  /** Mints the key for one paid invoice line, for `maxConcurrent` browsers, and answers its row, the key sealed to its buyer. */
  issue(invoice: StripeObject, line: StripeObject, maxConcurrent: number): LicenseRow {
    const bought = boughtColumns(invoice, line);
    const expiresAt = iso(Number(line.period?.end) + LICENSE_GRACE_S);
    const licensee = invoice.customer_email || bought.user_id;
    const { license, token } = this.deps.mint({ licensee, maxConcurrent, expiresAt });
    const row = { id: license.id, licensee, max_concurrent: license.maxConcurrent, expires_at: license.expiresAt };
    // Dated by its invoice, so an older invoice Stripe retries late never passes for the newest key.
    const created_at = invoice.created ? iso(Number(invoice.created)) : new Date(this.deps.now()).toISOString();
    const made = { created_at, created_by: 'stripe', revoked_at: null };
    return { ...row, ...made, ...bought, key_sealed: this.deps.seal(scopeOf(bought.user_id), token) };
  }

  /** The person's keys: the license they buy by the browser, and the one their plan includes. */
  async view(userId: string) {
    const rows = await this.deps.forUser(userId);
    const [plan, license] = [this.newest(rows.filter(cameWithPlan)), this.newest(rows.filter(soldByBrowser))];
    const included = plan && { ...plan, plan: planNameOf(rows) };
    if (!license) return { enabled: true, license, included };
    const [bought] = rows.filter(soldByBrowser);
    return { enabled: true, license: { ...license, ...billingOf(await this.subscriptionOf(bought)) }, included };
  }

  /** The newest of `rows` with its key opened, and the previous key's end while that one still works; null for none. */
  newest([current, previous]: LicenseRow[]) {
    if (!current) return null;
    const stillWorks = previous && new Date(previous.expires_at).getTime() > this.deps.now();
    return { ...shown(current, this.deps.open), previousExpiresAt: stillWorks ? previous.expires_at : null };
  }

  /** The Stripe subscription a license row was bought under, or null when Stripe cannot say. */
  subscriptionOf(row?: LicenseRow): Promise<StripeObject | null> {
    if (!row?.stripe_subscription_id) return Promise.resolve(null);
    return this.deps.stripe.get(`/subscriptions/${row.stripe_subscription_id}`).catch(() => null);
  }

  /** A Customer Portal page for the license's card, receipts and cancellation. */
  async portal(userId: string) {
    const latest = (await this.deps.forUser(userId)).find(soldByBrowser);
    if (!latest?.stripe_customer_id) throw notFound('License');
    const params = { customer: latest.stripe_customer_id, configuration: portalConfiguration() };
    const session = await this.deps.stripe.post('/billing_portal/sessions', {
      ...params,
      return_url: `${this.deps.returnUrl()}#self-hosted`,
    });
    return { url: session.url };
  }
}

/** The Stripe columns of a bought license: who paid, under which subscription, for which invoice. */
function boughtColumns(invoice: StripeObject, line: StripeObject) {
  const { metadata, subscription } = detailsOf(invoice);
  return {
    ...{ user_id: metadata.user_id, stripe_customer_id: invoice.customer, stripe_subscription_id: subscription },
    ...{ stripe_invoice_id: invoice.id, interval: licenseIntervalOf(priceOfLine(line)) },
  };
}

/** Says why a paid license invoice issued no key: someone has to look. */
const warn = (why: string) => console.warn(`[billing] ${why}`);

/** A license row as its buyer sees it, the key opened. */
const shown = (row: LicenseRow, open: LicenseDeps['open']) => ({
  ...{ id: row.id, browsers: Number(row.max_concurrent), interval: row.interval, expiresAt: row.expires_at },
  ...{ issuedAt: row.created_at, key: open(scopeOf(row.user_id), row.key_sealed) },
});

/** What Stripe says of the subscription: its state, and when it renews unless it is set to end. */
const billingOf = (sub: StripeObject | null) => ({
  status: sub?.status ?? null,
  cancelAtPeriodEnd: Boolean(sub?.cancel_at_period_end),
  renewsAt: sub && periodEndOf(sub) && !sub.cancel_at_period_end ? iso(Number(periodEndOf(sub))) : null,
});
