/**
 * Unit tests for admission against a person's plan: cloud time and how many at
 * once (including starts still on their way), agent steps, the hosted model,
 * the proxy rule, and the self-hosted license cap unless the license says this
 * is the hosted deployment.
 */
import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { Entitlements } from '../../../../src/modules/billing/entitlements.ts';
import {
  FREE_HOSTED_MINUTES,
  PLANS,
  RESERVATION_MS,
  TRIAL_AGENT_STEPS,
} from '../../../../src/modules/billing/constants.ts';
import { SERVER } from '../../../../src/modules/billing/reservations.ts';
import { HttpError } from '../../../../src/platform/errors.ts';
import { Status } from '../../../../src/platform/http-status.ts';

/** A key whose owner lookup fails, as when storage cannot be reached. */
const DOWN = 'k-down';

/** 15 March 2026, midday UTC. */
const NOW = Date.UTC(2026, 2, 15, 12);

/** Admission over fakes: key "k-<user>" belongs to <user>; any other key belongs to nobody. */
function fixture({
  rows = {} as Record<string, any>,
  used = {} as Record<string, number>,
  cloud = [] as string[],
  hostedDeployment = true,
  unclaimed = false,
  trialSteps = 0,
  licensed = 0,
} = {}) {
  const billed: string[] = [];
  const license: number[] = [];
  const ownModel = new Set<string>();
  const clock = { now: NOW };
  const model = { name: 'gpt-4o-mini' };
  const deps = {
    find: async (userId) => rows[userId] ?? null,
    usageSince: async () => used,
    ownerOf: async (key) => {
      if (key === DOWN) throw new HttpError(Status.UNAVAILABLE, 'owner unreadable', { code: 'owner_unavailable' });
      return key.startsWith('k-') ? key.split('-')[1] : null;
    },
    keyDigestsOf: async (userId) => new Set([`d:k-${userId}`, `d:k-${userId}-2`]),
    keyDigest: (key) => `d:${key}`,
    cloudKeys: () => cloud,
    billTo: (key, userId) => billed.push(`${key}>${userId}`),
    ownsModel: (key) => ownModel.has(key),
    modelOf: () => model.name,
    defaultModel: () => 'gpt-4o-mini',
    licenseAdmit: (count) => (license.push(count), { ok: count <= 5, message: 'needs a license' }),
    licensed: () => licensed,
    hostedDeployment: () => hostedDeployment,
    upgradeUrl: () => 'https://console.test/dashboard/billing',
    now: () => clock.now,
    unclaimed: async () => unclaimed,
    stepsOfKey: async () => trialSteps,
    claimUrl: (key) => `https://console.test/claim#${key}`,
  };
  return { e: new Entitlements(deps), billed, license, ownModel, clock, model };
}

/** An active paid subscription for `plan`. */
const paid = (plan: string, status = 'active') => ({
  user_id: 'u',
  plan,
  status,
  period_start: '2026-03-10T00:00:00.000Z',
});

describe('Entitlements', () => {
  it('rechecks admin upgrades and extra step grants on the next attempt without a reconnect', async () => {
    const rows: Record<string, any> = {};
    const used = { agent_steps: PLANS.free.steps };
    const { e, ownModel } = fixture({ rows, used });
    ownModel.add('k-u'); // the month's steps hold a Free person's own model; on Oya's model the day's minutes do
    await assert.rejects(e.admitAgent('k-u'), { code: 'plan_limit' });
    rows.u = { user_id: 'u', admin_plan: 'startup' };
    await e.admitAgent('k-u');
    used.agent_steps = PLANS.startup.steps;
    await assert.rejects(e.admitAgent('k-u'), { code: 'plan_limit' });
    e.deps.creditsFor = async () => ({ agent_steps: 100 });
    await e.admitAgent('k-u');
    used.agent_steps += 100;
    await assert.rejects(e.admitAgent('k-u'), { code: 'plan_limit' });
  });

  it('uses extra hours and AI credits to admit exhausted Free accounts until the extended cap', async () => {
    const used = { cloud_seconds: PLANS.free.cloudSeconds, hosted_llm_microusd: PLANS.free.llmMicroUsd };
    const { e } = fixture({ used });
    e.deps.creditsFor = async () => ({ cloud_seconds: 3600, hosted_llm_microusd: 1_000_000 });
    await e.admitCloud('k-u');
    await e.attribute('k-u'); // it connected, so Free's one place is not still held
    await e.admitAgent('k-u');
    used.cloud_seconds += 3600;
    await assert.rejects(e.admitCloud('k-u'), { code: 'plan_limit' });
    used.hosted_llm_microusd += 1_000_000;
    await assert.rejects(e.admitAgent('k-u'), { code: 'plan_limit' });
  });

  it('limits complimentary paid access to its allowance', async () => {
    const { e } = fixture({
      rows: { u: { user_id: 'u', admin_plan: 'developer' } },
      used: { cloud_seconds: PLANS.developer.cloudSeconds },
    });
    await assert.rejects(e.admitCloud('k-u'), { code: 'plan_limit' });
  });

  beforeEach(() => (process.env.STRIPE_SECRET_KEY = 'sk_test'));
  afterEach(() => delete process.env.STRIPE_SECRET_KEY);

  it('admits a Free person’s cloud browser while their hour lasts, and books their usage to them', async () => {
    const { e, billed } = fixture({ used: { cloud_seconds: 3599 } });
    await e.admitCloud('k-u');
    assert.deepEqual(billed, ['k-u>u']);
  });

  it('refuses a Free person’s cloud browser once the hour is used, with where to upgrade', async () => {
    const { e } = fixture({ used: { cloud_seconds: PLANS.free.cloudSeconds } });
    await assert.rejects(e.admitCloud('k-u'), (err: any) => {
      assert.equal(err.status, 402);
      assert.equal(err.code, 'plan_limit');
      assert.equal(err.upgrade_url, 'https://console.test/dashboard/billing');
      assert.match(err.message, /book a time with the founders: https:\/\/calendly\.com\//);
      assert.equal(err.contact, 'https://calendly.com/d/dvrm-r65-kkx/oya-founder-call');
      return true;
    });
  });

  it('lets a paid plan run past its included hours, as overage', async () => {
    const { e } = fixture({
      rows: { u: paid('developer') },
      used: { cloud_seconds: 10 * PLANS.developer.cloudSeconds },
    });
    await e.admitCloud('k-u');
  });

  it('runs one cloud browser at once on Free, 50 on Starter and 250 on Growth, and keeps older plans at theirs', async () => {
    const caps = { starter: 50, growth: 250, developer: 25, startup: 100 };
    const free = fixture({ cloud: ['k-u'] });
    await assert.rejects(free.e.admitCloud('k-u'), { message: /The free plan runs 1 cloud browser at once/ });
    for (const [plan, cap] of Object.entries(caps)) {
      const { e } = fixture({ rows: { u: paid(plan) }, cloud: Array(cap - 1).fill('k-u') });
      await e.admitCloud('k-u');
      await assert.rejects(e.admitCloud('k-u'), { code: 'plan_concurrency' });
    }
  });

  it('counts cloud browsers at once across all of a person’s keys', async () => {
    const { e } = fixture({ rows: { u: paid('developer') }, cloud: [...Array(23).fill('k-u'), 'k-u-2', 'k-other'] });
    await e.admitCloud('k-u');
    await assert.rejects(e.admitCloud('k-u'), { code: 'plan_concurrency' });
  });

  it('counts starts still on their way, so a burst of starts cannot pass the cap together', async () => {
    const { e } = fixture({ rows: { u: paid('developer') } });
    await e.admitCloud('k-u', 24);
    await assert.rejects(e.admitCloud('k-u', 2), { code: 'plan_concurrency' });
  });

  it('gives the last place to one of two starts made at the same moment', async () => {
    const { e } = fixture();
    const both = await Promise.allSettled([e.admitCloud('k-u'), e.admitCloud('k-u')]);
    assert.deepEqual(both.map((r) => r.status).sort(), ['fulfilled', 'rejected']);
  });

  it('frees a held place when the browser connects, or after a while', async () => {
    const { e, clock } = fixture();
    await e.admitCloud('k-u');
    await e.attribute('k-u');
    await e.admitCloud('k-u');
    await assert.rejects(e.admitCloud('k-u'), { code: 'plan_concurrency' });
    clock.now += RESERVATION_MS + 1;
    await e.admitCloud('k-u');
  });

  it('refuses a person whose last payment failed', async () => {
    const { e } = fixture({ rows: { u: paid('developer', 'past_due') } });
    await assert.rejects(e.admitCloud('k-u'), { status: 402, code: 'payment_required' });
  });

  it('never holds a key nobody owns to a plan (env keys, the fleet token)', async () => {
    const { e, billed } = fixture({ used: { cloud_seconds: 1e9 } });
    await e.admitCloud('env-key');
    await e.admitAgent('env-key');
    assert.deepEqual(billed, []);
  });

  it('forgets only the named project’s paid flag', () => {
    const { e } = fixture();
    e.paidKeys.add('abc123full');
    e.paidKeys.add('def456full');
    e.forgetPaid('prj_abc123');
    assert.deepEqual([...e.paidKeys], ['def456full']);
  });

  it('refuses, reserving and billing nothing, when the key’s owner cannot be read', async () => {
    const { e, billed } = fixture({ unclaimed: true });
    const unavailable = { status: Status.UNAVAILABLE, code: 'owner_unavailable' };
    await assert.rejects(e.admitCloud(DOWN), unavailable);
    await assert.rejects(e.admitAgent(DOWN), unavailable, 'never falls back to the trial path');
    assert.deepEqual(billed, []);
    assert.equal(e.reservations.count(SERVER), 0);
  });

  it('gives a key nobody claimed a day of trial steps, then asks for a free account', async () => {
    const { e } = fixture({ unclaimed: true, trialSteps: TRIAL_AGENT_STEPS - 1 });
    await e.admitAgent('trial-key');
    const { e: spent } = fixture({ unclaimed: true, trialSteps: TRIAL_AGENT_STEPS });
    await assert.rejects(spent.admitAgent('trial-key'), (err: any) => {
      assert.equal(err.status, 402);
      assert.equal(err.code, 'claim_required');
      assert.equal(err.claim_url, 'https://console.test/claim#trial-key');
      assert.match(err.message, /free Oya account/);
      return true;
    });
  });

  it('counts agent steps whoever’s model runs them: a Free person’s 501st step is refused', async () => {
    const { e, ownModel } = fixture({ used: { agent_steps: PLANS.free.steps } });
    ownModel.add('k-u');
    await assert.rejects(e.admitAgent('k-u'), { status: 402, code: 'plan_limit' });
  });

  it('holds a Free person on the hosted model to its allowance, but not one with their own model', async () => {
    const { e, ownModel } = fixture({ used: { agent_steps: 1, hosted_llm_microusd: PLANS.free.llmMicroUsd } });
    await assert.rejects(e.admitAgent('k-u'), { code: 'plan_limit' });
    ownModel.add('k-u');
    await e.admitAgent('k-u');
  });

  it('stops a Free person on Oya’s model once the day’s free minutes are used, saying when they return', async () => {
    const { e } = fixture({ used: { hosted_llm_seconds: FREE_HOSTED_MINUTES * 60 } });
    await assert.rejects(e.admitAgent('k-u'), (err: any) => {
      assert.deepEqual(
        [err.status, err.code, err.limit, err.plan],
        [402, 'free_minutes_used', FREE_HOSTED_MINUTES, 'free'],
      );
      assert.match(err.message, /free minutes are used up\. They return 24 hours after you use them/);
      assert.equal(err.used, undefined);
      return true;
    });
    await assert.doesNotReject(
      fixture({ used: { hosted_llm_seconds: FREE_HOSTED_MINUTES * 60 - 1 } }).e.admitAgent('k-u'),
    );
  });

  it('runs a Free person’s free minutes on the deployment’s default model only, so a dearer one cannot drain them', async () => {
    const { e, model } = fixture({ rows: { p: paid('developer') } });
    model.name = 'gpt-4o';
    await assert.rejects(e.admitAgent('k-u'), {
      status: 400,
      code: 'model_not_hosted',
      message: /free minutes run on gpt-4o-mini/,
    });
    await assert.rejects(e.admitAgent('k-u', 'gpt-4.1'), { status: 400, code: 'model_not_hosted' });
    await assert.doesNotReject(e.admitAgent('k-p'));
  });

  it('does not cut a Free person’s free minutes short at the month’s steps, which still hold their own model', async () => {
    const { e, ownModel } = fixture({ used: { agent_steps: PLANS.free.steps * 3 } });
    await assert.doesNotReject(e.admitAgent('k-u'));
    ownModel.add('k-u');
    await assert.rejects(e.admitAgent('k-u'), { status: 402, code: 'plan_limit' });
  });

  it('never holds a person’s own model, or a paid plan, to the free minutes', async () => {
    const spent = { hosted_llm_seconds: FREE_HOSTED_MINUTES * 600 };
    const own = fixture({ used: spent });
    own.ownModel.add('k-u');
    await assert.doesNotReject(own.e.admitAgent('k-u'));
    await assert.doesNotReject(fixture({ used: spent, rows: { u: paid('developer') } }).e.admitAgent('k-u'));
  });

  it('tells the app the free minutes only for a Free person’s key on Oya’s model', async () => {
    const { e, ownModel } = fixture({ rows: { p: paid('developer') } });
    assert.equal(await e.freeMinutes('k-u'), FREE_HOSTED_MINUTES);
    assert.equal(await e.freeMinutes('k-p'), 0);
    assert.equal(await e.freeMinutes('env-key'), 0);
    ownModel.add('k-u');
    assert.equal(await e.freeMinutes('k-u'), 0);
  });

  it('raises a project’s browser limit to its owner’s paid plan, a granted one included, billing nothing', async () => {
    const rows = { d: paid('developer'), s: paid('startup'), g: { user_id: 'g', admin_plan: 'startup' } };
    const { e, billed } = fixture({ rows });
    assert.equal(await e.planConcurrency('k-d'), PLANS.developer.concurrent);
    assert.equal(await e.planConcurrency('k-s'), PLANS.startup.concurrent);
    assert.equal(await e.planConcurrency('k-g'), PLANS.startup.concurrent);
    assert.deepEqual(billed, []);
  });

  it('keeps the paid limit while a payment is late, and drops it once the plan ends', async () => {
    const { e } = fixture({ rows: { l: paid('developer', 'past_due'), c: paid('developer', 'canceled') } });
    assert.equal(await e.planConcurrency('k-l'), PLANS.developer.concurrent);
    assert.equal(await e.planConcurrency('k-c'), 0);
  });

  it('raises no limit for a Free person or a key nobody owns', async () => {
    const { e } = fixture();
    assert.equal(await e.planConcurrency('k-u'), 0);
    assert.equal(await e.planConcurrency('env-key'), 0);
  });

  it('runs the hosted model only on models it prices, whatever the plan', async () => {
    const { e, model, ownModel } = fixture({ rows: { u: paid('startup') } });
    model.name = 'o1-pro';
    await assert.rejects(e.admitAgent('k-u'), { status: 400, code: 'model_not_hosted' });
    ownModel.add('k-u');
    await e.admitAgent('k-u');
  });

  it('gives the residential proxy only to keys it knows are on a paid plan', async () => {
    const { e } = fixture({ rows: { v: paid('startup') } });
    assert.equal(e.proxyAllowed('k-v'), false, 'unknown until the owner is looked up');
    await e.admitCloud('k-u');
    await e.admitCloud('k-v');
    assert.equal(e.proxyAllowed('k-u'), false);
    assert.equal(e.proxyAllowed('k-v'), true);
  });

  it('learns a reconnecting browser’s owner before it is welcomed', async () => {
    const { e, billed } = fixture({ rows: { u: paid('developer') } });
    await e.attribute('k-u');
    assert.deepEqual(billed, ['k-u>u']);
    assert.equal(e.proxyAllowed('k-u'), true);
  });

  it('attributes a late payer without throwing, and without the proxy', async () => {
    const { e } = fixture({ rows: { u: paid('developer', 'past_due') } });
    await e.attribute('k-u');
    assert.equal(e.proxyAllowed('k-u'), false);
  });

  it('holds a server that is not the licensed hosted deployment to the cap, Stripe key or not', async () => {
    const { e } = fixture({ cloud: ['a', 'b', 'c', 'd', 'e'], hostedDeployment: false });
    await assert.rejects(e.admitCloud('env-key'), { code: 'license_required' });
  });

  describe('self-hosted, with no plans', () => {
    beforeEach(() => delete process.env.STRIPE_SECRET_KEY);

    it('asks the license about every cloud browser on the server plus the new ones', async () => {
      const { e, license } = fixture({ cloud: ['a', 'b', 'c', 'd'], hostedDeployment: false });
      await e.admitCloud('k-u');
      assert.deepEqual(license, [5]);
    });

    it('refuses the sixth cloud browser without a license, linking where to buy one and where to book the founders', async () => {
      const { e } = fixture({ cloud: ['a', 'b', 'c', 'd', 'e'], hostedDeployment: false });
      await assert.rejects(e.admitCloud('k-u'), {
        status: 402,
        code: 'license_required',
        upgrade_url: 'https://oyabrowser.com/dashboard/billing#self-hosted',
        contact: 'https://calendly.com/d/dvrm-r65-kkx/oya-founder-call',
      });
    });

    it('counts starts on their way against the cap too', async () => {
      const { e } = fixture({ hostedDeployment: false });
      await e.admitCloud('k-u', 5);
      await assert.rejects(e.admitCloud('k-u'), { code: 'license_required' });
    });

    it('raises a project’s browser limit to what the server’s license covers, reading no owner to say so', async () => {
      assert.equal(await fixture({ hostedDeployment: false, licensed: 50 }).e.planConcurrency(DOWN), 50);
      assert.equal(await fixture({ hostedDeployment: false }).e.planConcurrency(DOWN), 0);
    });

    it('has no plans to hold agents or proxies to', async () => {
      const { e } = fixture({ used: { agent_steps: 1e9 }, hostedDeployment: false });
      await e.admitAgent('k-u');
      assert.equal(e.proxyAllowed('k-u'), true);
      await e.attribute('k-u');
    });
  });
});
