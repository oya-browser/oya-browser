/**
 * Unit tests for the free CAPTCHA solves the hosted deployment lends an account with no solver key:
 * who gets them, that the count is the person's and exact, and that a self-hosted server is untouched.
 */
import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { ownDataDir, restoreEnv } from '../../support/data-dir.ts';

ownDataDir();
const keyConfig = await import('../../../../src/modules/config/service.ts');
const { resetFreeSolves } = await import('../../../../src/modules/config/free-solves.ts');
const { store } = await import('../../../../src/modules/config/store.ts');
const { registerApiKey } = await import('../../../../src/modules/auth/service.ts');
const { PLANS } = await import('../../../../src/modules/billing/constants.ts');
const { saveStripe } = await import('../../../../src/modules/billing/repository.ts');
const FREE_CAPTCHA_SOLVES = PLANS.free.captchaSolves;

const ENV = ['STRIPE_SECRET_KEY', 'OYA_CAPTCHA_API_KEY', 'OYA_CAPTCHA_PROVIDER'];
const [FIRST, SECOND, STRANGER] = ['oya_free_first_key', 'oya_free_second_key', 'oya_free_unowned_key'];
let saved: Record<string, string | undefined>;

/** Takes and bills `count` free solves on a key. */
async function spend(key: string, count: number) {
  for (let i = 0; i < count; i++) {
    const { free } = await keyConfig.captchaFor(key);
    assert.equal(free.take(), true);
    free.settle(true);
  }
}

describe('free CAPTCHA solves', () => {
  beforeEach(async () => {
    saved = Object.fromEntries(ENV.map((k) => [k, process.env[k]]));
    Object.assign(process.env, {
      STRIPE_SECRET_KEY: 'sk_test',
      OYA_CAPTCHA_API_KEY: 'operator-solver',
      OYA_CAPTCHA_PROVIDER: '2captcha',
    });
    keyConfig.reset();
    resetFreeSolves();
    await registerApiKey(FIRST, 'user-free', 'first');
    await registerApiKey(SECOND, 'user-free', 'second');
    await saveStripe('user-free', { plan: 'free', status: 'canceled', period_start: null });
  });
  afterEach(() => {
    for (const [k, v] of Object.entries(saved)) restoreEnv(k, v);
    keyConfig.reset();
  });

  it('lends the operator’s key and solver, as a pair, to an account with no solver key', async () => {
    const { env, free } = await keyConfig.captchaFor(FIRST);
    assert.deepEqual([env.OYA_CAPTCHA_PROVIDER, env.OYA_CAPTCHA_API_KEY], ['2captcha', 'operator-solver']);
    assert.ok(free);
  });

  it('counts by person: two keys of one account share the free solves, and the last one ends them', async () => {
    await spend(FIRST, FREE_CAPTCHA_SOLVES - 1);
    await spend(SECOND, 1);
    assert.equal((await keyConfig.captchaFor(FIRST)).free.take(), false);
    assert.equal((await keyConfig.captchaFor(SECOND)).free.take(), false);
  });

  it('grants only one of several solves racing for the last free one', async () => {
    await spend(FIRST, FREE_CAPTCHA_SOLVES - 1);
    const racers = await Promise.all([FIRST, SECOND, FIRST].map((key) => keyConfig.captchaFor(key)));
    assert.deepEqual(
      racers.map((r) => r.free.take()),
      [true, false, false],
    );
  });

  it('does not count a solve the solver was not paid for, and gives the held one back', async () => {
    await spend(FIRST, FREE_CAPTCHA_SOLVES - 1);
    const { free } = await keyConfig.captchaFor(FIRST);
    free.take();
    free.settle(false);
    assert.equal((await keyConfig.captchaFor(FIRST)).free.take(), true);
  });

  it('keeps the count in the settings store, so a restart does not hand the solves out again', async () => {
    await spend(FIRST, 2);
    assert.equal(store.get('u:user-free').free_solves, '2');
    resetFreeSolves();
    await spend(FIRST, FREE_CAPTCHA_SOLVES - 2);
    assert.equal((await keyConfig.captchaFor(FIRST)).free.take(), false);
  });

  it('never counts or limits an account with its own key, which goes to its own solver', async () => {
    await spend(FIRST, FREE_CAPTCHA_SOLVES);
    await keyConfig.set(FIRST, { captcha_solver: 'capsolver', captcha_api_key: 'own-key' });
    const { env, free } = await keyConfig.captchaFor(FIRST);
    assert.deepEqual([env.OYA_CAPTCHA_PROVIDER, env.OYA_CAPTCHA_API_KEY, free], ['capsolver', 'own-key', undefined]);
  });

  /** Puts the account on a paid plan for the period starting at `since`. */
  const subscribe = (plan: string, since: string, status = 'active') =>
    saveStripe('user-free', { plan, status, period_start: since });
  const [JANUARY, FEBRUARY] = ['2027-01-05T00:00:00.000Z', '2027-02-05T00:00:00.000Z'];

  it('lends a paid plan its own number of solves, and ends them there', async () => {
    await subscribe('starter', JANUARY);
    const { free } = await keyConfig.captchaFor(FIRST);
    assert.deepEqual([free.limit, free.period], [PLANS.starter.captchaSolves, true]);
    await spend(FIRST, PLANS.starter.captchaSolves);
    assert.equal((await keyConfig.captchaFor(SECOND)).free.take(), false);
  });

  it('gives a larger plan more, and a late payer keeps the plan’s solves', async () => {
    await subscribe('growth', JANUARY, 'past_due');
    assert.equal((await keyConfig.captchaFor(FIRST)).free.limit, PLANS.growth.captchaSolves);
  });

  it('starts a paid plan’s count again each billing period', async () => {
    await subscribe('starter', JANUARY);
    await spend(FIRST, PLANS.starter.captchaSolves);
    await subscribe('starter', FEBRUARY);
    assert.equal((await keyConfig.captchaFor(FIRST)).free.take(), true);
  });

  it('counts a solve that settles after its period ended in the new period, never back in the old one', async () => {
    await subscribe('starter', JANUARY);
    const { free: old } = await keyConfig.captchaFor(FIRST);
    old.take();
    await subscribe('starter', FEBRUARY);
    await spend(FIRST, 1);
    old.settle(true);
    assert.equal(store.get('u:user-free').plan_solves, `${FEBRUARY}|2`);
  });

  it('keeps counting when a period’s start moves back, as under a comped plan, and does not lend without limit', async () => {
    await subscribe('starter', FEBRUARY);
    await spend(FIRST, PLANS.starter.captchaSolves - 1);
    await subscribe('starter', JANUARY);
    await spend(FIRST, 1);
    assert.equal((await keyConfig.captchaFor(FIRST)).free.take(), false);
  });

  it('keeps Free’s lifetime count apart: paying does not spend it, and leaving does not refill it', async () => {
    await spend(FIRST, FREE_CAPTCHA_SOLVES);
    await subscribe('starter', JANUARY);
    await spend(FIRST, 3);
    await subscribe('starter', JANUARY, 'canceled');
    const { free } = await keyConfig.captchaFor(FIRST);
    assert.deepEqual([free.limit, free.period, free.take()], [FREE_CAPTCHA_SOLVES, false, false]);
  });

  it('lends nothing to a key nobody owns, which could otherwise be minted for more', async () => {
    const { env, free } = await keyConfig.captchaFor(STRANGER);
    assert.deepEqual([env.OYA_CAPTCHA_API_KEY, free], [undefined, undefined]);
  });

  it('lends nothing when the operator has no solver key', async () => {
    delete process.env.OYA_CAPTCHA_API_KEY;
    const { env, free } = await keyConfig.captchaFor(FIRST);
    assert.deepEqual([env.OYA_CAPTCHA_API_KEY, free], [undefined, undefined]);
  });

  it('leaves a self-hosted server as it was: its own key for every solve, uncounted', async () => {
    delete process.env.STRIPE_SECRET_KEY;
    const { env, free } = await keyConfig.captchaFor(STRANGER);
    assert.deepEqual([env.OYA_CAPTCHA_API_KEY, free], ['operator-solver', undefined]);
  });
});
