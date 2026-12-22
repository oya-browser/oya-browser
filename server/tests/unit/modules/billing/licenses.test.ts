/**
 * Unit tests for issuing self-hosted licenses, with a plan or by the browser: one key
 * per paid invoice however often Stripe delivers it, and the key shown only to
 * the person who bought it.
 */
import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { LicenseSales } from '../../../../src/modules/billing/licenses.ts';

/** 15 March 2026, midday UTC. */
const NOW = Date.UTC(2026, 2, 15, 12);
/** Seconds for 10 April 2026, the paid period's end. */
const PERIOD_END = Date.UTC(2026, 3, 10) / 1000;
/** Fourteen days of grace, in seconds. */
const GRACE = 14 * 86400;

/** License sales over rows in memory, a Stripe that records its calls, and a minter that counts. */
function fixture(subscription: any = null) {
  const rows: any[] = [];
  const posts: any[] = [];
  const minted: any[] = [];
  const stripe = {
    post: async (path, params) => (posts.push({ path, params }), { url: `https://stripe.test${path}` }),
    get: async () => (subscription ? subscription : Promise.reject(new Error('none'))),
  };
  const deps = {
    stripe,
    mint: (req) => (minted.push(req), { license: { id: `L${minted.length}`, ...req }, token: `KEY${minted.length}` }),
    seal: (scope, value) => `${scope}|${value}`,
    open: (scope, sealed) => {
      const [s, value] = sealed.split('|');
      if (s !== scope) throw new Error('wrong scope');
      return value;
    },
    byInvoice: async (id) => rows.find((r) => r.stripe_invoice_id === id) ?? null,
    forUser: async (id) => rows.filter((r) => r.user_id === id && !r.revoked_at).reverse(),
    insert: async (row) => void rows.push(row),
    revokedUnder: async (sub) => rows.some((r) => r.stripe_subscription_id === sub && r.revoked_at),
    revokeUnder: async (sub, at) =>
      rows.filter((r) => r.stripe_subscription_id === sub && !r.revoked_at).map((r) => (r.revoked_at = at)).length,
    revokeInvoice: async (id, at) =>
      rows.filter((r) => r.stripe_invoice_id === id && !r.revoked_at).map((r) => (r.revoked_at = at)).length,
    returnUrl: () => 'https://console.test/dashboard/billing',
    now: () => NOW,
  };
  return { sales: new LicenseSales(deps as any), rows, posts, minted };
}

/** A paid invoice for `quantity` browsers on `price`, for user u1, in API 2025-03-31's shape. */
const paid = (id = 'in_1', quantity = 12, price = 'license_month', kind = 'self_hosted_license') => ({
  type: 'invoice.paid',
  data: {
    object: {
      id,
      customer: 'cus_1',
      customer_email: 'ops@acme.test',
      parent: { subscription_details: { subscription: 'sub_L', metadata: { user_id: 'u1', kind } } },
      lines: { data: [{ quantity, period: { end: PERIOD_END }, pricing: { price_details: { price } } }] },
    },
  },
});

describe('LicenseSales', () => {
  beforeEach(() =>
    Object.assign(process.env, {
      STRIPE_PRICE_LICENSE_MONTH: 'license_month',
      STRIPE_PRICE_LICENSE_YEAR: 'license_year',
    }),
  );
  afterEach(() => ['STRIPE_PRICE_LICENSE_MONTH', 'STRIPE_PRICE_LICENSE_YEAR'].forEach((n) => delete process.env[n]));

  it('issues one key for a paid invoice, for its browsers, good until its period ends plus the grace', async () => {
    const { sales, rows, minted } = fixture();
    await sales.applyEvent(paid());
    const expiresAt = new Date((PERIOD_END + GRACE) * 1000).toISOString();
    assert.deepEqual(minted, [{ licensee: 'ops@acme.test', maxConcurrent: 12, expiresAt }]);
    assert.equal(rows[0].created_by, 'stripe');
    assert.equal(rows[0].interval, 'month');
    assert.equal(rows[0].stripe_subscription_id, 'sub_L');
    assert.equal(rows[0].key_sealed, 'license:u1|KEY1');
  });

  it('issues nothing more when Stripe delivers the same invoice again', async () => {
    const { sales, rows, minted } = fixture();
    await sales.applyEvent(paid());
    await sales.applyEvent(paid());
    assert.equal(rows.length, 1);
    assert.equal(minted.length, 1);
  });

  it('ignores plan invoices, other prices and other events', async () => {
    const { sales, rows } = fixture();
    await sales.applyEvent(paid('in_2', 1, 'base_dev', undefined));
    await sales.applyEvent({ ...paid('in_4'), type: 'invoice.payment_failed' });
    await sales.applyEvent({ type: 'invoice.paid' });
    assert.equal(rows.length, 0);
  });

  it('after a quantity change issues the key for the new period, not the proration line for the old one', async () => {
    const { sales, minted } = fixture();
    const event = paid('in_1', 20);
    const old = {
      quantity: 12,
      period: { end: PERIOD_END - 86400 },
      pricing: { price_details: { price: 'license_month' } },
    };
    event.data.object.lines.data.unshift(old as any);
    await sales.applyEvent(event);
    assert.equal(minted[0].maxConcurrent, 20);
  });

  it('warns when a paid license invoice carries no current license price, as after a price rotation', async (t) => {
    const warn = t.mock.method(console, 'warn', () => {});
    const { sales, rows } = fixture();
    await sales.applyEvent(paid('in_1', 12, 'retired_price'));
    assert.equal(rows.length, 0);
    assert.match(String(warn.mock.calls[0].arguments[0]), /in_1 has no current license price/);
  });

  it('issues no new key on a subscription whose key was revoked, ends its billing, and says to refund', async (t) => {
    const warn = t.mock.method(console, 'warn', () => {});
    const { sales, rows, posts } = fixture();
    await sales.applyEvent(paid('in_1'));
    rows[0].revoked_at = '2026-03-20T00:00:00.000Z';
    await sales.applyEvent(paid('in_2'));
    assert.equal(rows.length, 1);
    assert.deepEqual(posts, [{ path: '/subscriptions/sub_L', params: { cancel_at_period_end: true } }]);
    assert.match(String(warn.mock.calls[0].arguments[0]), /in_2 paid on a revoked subscription, refund it by hand/);
  });

  it('reads the line price from before API 2025-03-31 too', async () => {
    const { sales, rows } = fixture();
    const event = paid();
    event.data.object.lines.data[0] = {
      quantity: 7,
      period: { end: PERIOD_END },
      price: { id: 'license_year' },
    } as any;
    await sales.applyEvent(event);
    assert.equal(rows[0].interval, 'year');
  });

  it('stores nothing when issuing the key fails, so Stripe retries the delivery', async () => {
    const { sales, rows } = fixture();
    (sales.deps as any).mint = () => {
      throw new Error('no signing key');
    };
    await assert.rejects(sales.applyEvent(paid()));
    assert.equal(rows.length, 0);
  });

  it('shows the buyer their key, browsers and renewal', async () => {
    const sub = {
      status: 'active',
      cancel_at_period_end: false,
      items: { data: [{ current_period_end: PERIOD_END }] },
    };
    const { sales } = fixture(sub);
    await sales.applyEvent(paid());
    const { license } = (await sales.view('u1')) as any;
    assert.equal(license.key, 'KEY1');
    assert.equal(license.browsers, 12);
    assert.equal(license.status, 'active');
    assert.equal(license.renewsAt, new Date(PERIOD_END * 1000).toISOString());
    assert.equal(license.previousExpiresAt, null);
  });

  it('shows nobody else’s key', async () => {
    const { sales } = fixture();
    await sales.applyEvent(paid());
    assert.deepEqual(await sales.view('u2'), { enabled: true, license: null, included: null });
  });

  it('after a renewal shows the new key and when the old one stops', async () => {
    const { sales } = fixture();
    await sales.applyEvent(paid('in_1'));
    await sales.applyEvent(paid('in_2'));
    const { license } = (await sales.view('u1')) as any;
    assert.equal(license.key, 'KEY2');
    assert.equal(license.previousExpiresAt, new Date((PERIOD_END + GRACE) * 1000).toISOString());
  });

  it('shows no renewal once the license is set to end, and still shows the key when Stripe cannot be reached', async () => {
    const { sales } = fixture({ status: 'active', cancel_at_period_end: true, current_period_end: PERIOD_END });
    await sales.applyEvent(paid());
    const { license } = (await sales.view('u1')) as any;
    assert.equal(license.renewsAt, null);
    assert.equal(license.cancelAtPeriodEnd, true);
    const offline = fixture();
    await offline.sales.applyEvent(paid());
    assert.equal(((await offline.sales.view('u1')) as any).license.key, 'KEY1');
  });

  it('opens the Portal for the license’s customer, and 404s without a license', async () => {
    const { sales, posts } = fixture();
    await assert.rejects(sales.portal('u1'), { status: 404 });
    await sales.applyEvent(paid());
    assert.deepEqual(await sales.portal('u1'), { url: 'https://stripe.test/billing_portal/sessions' });
    assert.equal(posts[0].params.customer, 'cus_1');
    assert.equal(posts[0].params.return_url, 'https://console.test/dashboard/billing#self-hosted');
  });
});

/** A paid plan invoice for user u1: its base line on `price`, after a usage line. */
const planPaid = (id = 'in_p1', price = 'base_starter', extra: any[] = []) => {
  const event: any = paid(id, 1, price, '');
  event.data.object.lines.data.unshift({ amount: 40, period: { end: PERIOD_END - 1 }, price: { id: 'minutes' } });
  event.data.object.lines.data.push(...extra);
  return event;
};

describe('the license a plan includes', () => {
  const PRICES = {
    STRIPE_PRICES_STARTER: 'base_starter,minutes',
    STRIPE_PRICES_GROWTH: 'base_growth,minutes_g',
    STRIPE_PRICES_DEVELOPER: 'base_dev,minutes_d',
    STRIPE_LEGACY_BASE_PRICES_DEVELOPER: 'base_dev_20',
    STRIPE_PRICE_LICENSE_MONTH: 'license_month',
  };
  beforeEach(() => Object.assign(process.env, PRICES));
  afterEach(() => Object.keys(PRICES).forEach((name) => delete process.env[name]));

  it('comes with each payment, for the plan’s browsers, good for the period paid plus the grace', async () => {
    const { sales, rows, minted } = fixture();
    await sales.applyEvent(planPaid());
    const expiresAt = new Date((PERIOD_END + GRACE) * 1000).toISOString();
    assert.deepEqual(minted, [{ licensee: 'ops@acme.test', maxConcurrent: 50, expiresAt }]);
    assert.equal(rows[0].created_by, 'plan:starter');
    await sales.applyEvent(planPaid('in_p2', 'base_growth'));
    assert.equal(minted[1].maxConcurrent, 250);
  });

  it('is dated by its invoice, so an older one retried late does not pass for the newest', async () => {
    const { sales, rows } = fixture();
    const event = planPaid();
    event.data.object.created = PERIOD_END - 86400;
    await sales.applyEvent(event);
    assert.equal(rows[0].created_at, new Date((PERIOD_END - 86400) * 1000).toISOString());
  });

  it('is issued once however often Stripe delivers the invoice', async () => {
    const { sales, rows } = fixture();
    await sales.applyEvent(planPaid());
    await sales.applyEvent(planPaid());
    assert.equal(rows.length, 1);
  });

  it('does not come with an older plan, or an invoice for usage alone', async () => {
    const { sales, rows } = fixture();
    for (const price of ['base_dev', 'base_dev_20', 'minutes']) await sales.applyEvent(planPaid('in_' + price, price));
    assert.equal(rows.length, 0);
  });

  it('is for the plan moved to, not the one Stripe credits back', async () => {
    const { sales, minted } = fixture();
    const credit = { amount: -90000, period: { end: PERIOD_END }, price: { id: 'base_starter' } };
    await sales.applyEvent(planPaid('in_up', 'base_growth', [credit]));
    assert.equal(minted[0].maxConcurrent, 250);
  });

  it('is found on an invoice too long for its event to carry', async () => {
    const { sales, rows } = fixture();
    const event = planPaid();
    const all = event.data.object.lines.data;
    event.data.object.lines = { has_more: true, data: all.slice(0, 1) };
    (sales.deps.stripe as any).get = async (path) => (assert.equal(path, '/invoices/in_p1/lines'), { data: all });
    await sales.applyEvent(event);
    assert.equal(rows.length, 1);
  });

  it('is taken back alone when its payment is refunded: the plan goes on, and the next payment issues another', async (t) => {
    t.mock.method(console, 'warn', () => {});
    const { sales, rows, posts } = fixture();
    await sales.applyEvent(planPaid('in_p1'));
    await sales.applyEvent(planPaid('in_p2'));
    await sales.applyEvent({ type: 'charge.refunded', data: { object: { refunded: true, invoice: 'in_p1' } } });
    assert.deepEqual(
      rows.map((r) => Boolean(r.revoked_at)),
      [true, false],
    );
    assert.deepEqual(posts, []);
    await sales.applyEvent(planPaid('in_p3'));
    assert.equal(rows.length, 3);
  });

  it('is shown beside a license still held by the browser, each with its own key', async () => {
    const { sales } = fixture({ status: 'active', cancel_at_period_end: false });
    await sales.applyEvent(paid('in_1', 12));
    await sales.applyEvent(planPaid());
    const { license, included } = (await sales.view('u1')) as any;
    assert.deepEqual([license.key, license.browsers, license.previousExpiresAt], ['KEY1', 12, null]);
    assert.deepEqual([included.key, included.browsers, included.plan], ['KEY2', 50, 'starter']);
  });

  it('leaves the license Portal to a license sold by the browser', async () => {
    const { sales } = fixture();
    await sales.applyEvent(planPaid());
    await assert.rejects(sales.portal('u1'), { status: 404 });
  });
});
