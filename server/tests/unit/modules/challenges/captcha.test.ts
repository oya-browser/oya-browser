/**
 * Unit tests for CAPTCHA handling through a scripted page: detection, leaving
 * provider-solved challenges alone, solving externally and placing the token,
 * and reporting (never throwing) every failure.
 */
import { describe, it, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { CAPTCHA_POLL_MS } from '../../../../src/modules/challenges/constants.ts';
import { advance, json, stubFetch } from '../../support/http.ts';
import { scriptedPage } from '../../support/challenges.ts';

// The solver sleeps through timers/promises, whose binding is fixed when first
// imported: importing with the clock mocked lets mock.timers drive it.
mock.timers.enable({ apis: ['setTimeout'] });
const { handle, DETECT_JS, applyTokenJS } = await import('../../../../src/modules/challenges/captcha.ts');
mock.timers.reset();

/** A Turnstile challenge, as DETECT_JS reports it. */
const FOUND = { present: true, type: 'turnstile', sitekey: 'sk', url: 'https://site.example/', invisible: false };
/** Solver settings with a key. */
const ENV = { OYA_CAPTCHA_API_KEY: 'cap-key' };

describe('captcha.handle', () => {
  beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'Date'] }));
  afterEach(() => {
    mock.timers.reset();
    mock.restoreAll();
  });

  it('reports nothing when the page has no challenge', async () => {
    const evaluate = scriptedPage([[DETECT_JS, [{ present: false }]]]);
    assert.deepEqual(await handle(evaluate, { env: ENV }), { present: false, solved: false, method: 'none' });
  });

  it('leaves a challenge to a provider that solves natively', async () => {
    const calls = stubFetch(() => json({}));
    const evaluate = scriptedPage([[DETECT_JS, [FOUND]]]);
    const result = await handle(evaluate, { providerSolves: true, env: ENV });
    assert.equal(result.method, 'provider');
    assert.match(result.note, /solves natively/);
    assert.equal(calls.length, 0, 'solving twice would pay twice');
  });

  it('only detects when asked not to solve', async () => {
    const evaluate = scriptedPage([[DETECT_JS, [FOUND]]]);
    assert.deepEqual(await handle(evaluate, { solve: false, env: ENV }), { ...FOUND, solved: false, method: 'none' });
  });

  it('says how to fix it when no solver is configured', async () => {
    const evaluate = scriptedPage([[DETECT_JS, [FOUND]]]);
    const result = await handle(evaluate, { env: {} });
    assert.equal(result.solved, false);
    assert.match(result.error, /OYA_CAPTCHA_API_KEY/);
    assert.match(result.error, /'capsolver' or '2captcha'/, 'both solvers that work are named');
  });

  it('solves externally and places the token in the page', async () => {
    stubFetch((url) =>
      url.endsWith('/createTask') ? json({ taskId: 't' }) : json({ status: 'ready', solution: { token: 'tok' } }),
    );
    const evaluate = scriptedPage([
      [DETECT_JS, [FOUND]],
      [applyTokenJS('turnstile', 'tok'), [{ placed: true }]],
    ]);
    const pending = handle(evaluate, { env: ENV });
    await advance(CAPTCHA_POLL_MS);
    assert.deepEqual(await pending, { ...FOUND, solved: true, method: 'solver' });
  });

  it('does not call a token nobody accepted solved', async () => {
    stubFetch((url) =>
      url.endsWith('/createTask') ? json({ taskId: 't' }) : json({ status: 'ready', solution: { token: 'tok' } }),
    );
    const evaluate = scriptedPage([
      [DETECT_JS, [FOUND]],
      [applyTokenJS('turnstile', 'tok'), [{ placed: false }]],
    ]);
    const pending = handle(evaluate, { env: ENV });
    await advance(CAPTCHA_POLL_MS);
    const result = await pending;
    assert.equal(result.solved, false);
    assert.equal(result.error, 'Solved, but no field accepted the token');
  });

  it('reports a solver failure instead of throwing', async () => {
    stubFetch(() => json({}, 500));
    const evaluate = scriptedPage([[DETECT_JS, [FOUND]]]);
    const result = await handle(evaluate, { env: ENV });
    assert.deepEqual(
      { solved: result.solved, method: result.method, error: result.error },
      {
        solved: false,
        method: 'solver',
        error: 'capsolver returned 500',
      },
    );
  });
});

describe('captcha.handle on a lent solve', () => {
  beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'Date'] }));
  afterEach(() => {
    mock.timers.reset();
    mock.restoreAll();
  });

  /** A lender with `left` solves, recording how each was settled. */
  const lender = (left: number) => {
    const settled: boolean[] = [];
    /** Holds one while any are left. */
    const take = () => left-- > 0;
    /** Records the outcome. */
    const settle = (billed: boolean) => void settled.push(billed);
    return { free: { limit: 10, period: false, take, settle }, settled };
  };
  /** The lent solver: 2Captcha, on the lender's key. */
  const LENT = { OYA_CAPTCHA_API_KEY: 'operator-key', OYA_CAPTCHA_PROVIDER: '2captcha' };

  it('asks for the account’s own key once the free solves are used, without calling the solver', async () => {
    const calls = stubFetch(() => json({}));
    const { free, settled } = lender(0);
    const result = await handle(scriptedPage([[DETECT_JS, [FOUND]]]), { env: LENT, free });
    assert.equal(result.error, 'Your 10 free solves are used. Add your own solver API key in Settings > Verification.');
    assert.deepEqual([result.solved, result.method, calls.length, settled], [false, 'none', 0, []]);
  });

  it('tells a paid plan its solves for the billing period are used', async () => {
    const free = { ...lender(0).free, limit: 5000, period: true };
    const result = await handle(scriptedPage([[DETECT_JS, [FOUND]]]), { env: LENT, free });
    assert.equal(
      result.error,
      'Your plan’s 5,000 CAPTCHA solves for this billing period are used. Add your own solver API key in Settings > Verification.'.replace(
        '’',
        "'",
      ),
    );
  });

  it('counts a lent solve once the solver returns a token', async () => {
    stubFetch((url) =>
      url.endsWith('/createTask') ? json({ taskId: 't' }) : json({ status: 'ready', solution: { token: 'tok' } }),
    );
    const evaluate = scriptedPage([
      [DETECT_JS, [FOUND]],
      [applyTokenJS('turnstile', 'tok'), [{ placed: true }]],
    ]);
    const { free, settled } = lender(1);
    const pending = handle(evaluate, { env: LENT, free });
    await advance(CAPTCHA_POLL_MS);
    assert.equal((await pending).solved, true);
    assert.deepEqual(settled, [true]);
  });

  it('does not count a lent solve that failed, and never names the lender’s solver, key or balance', async () => {
    stubFetch(() => json({ errorId: 10, errorCode: 'ERROR_ZERO_BALANCE' }));
    const { free, settled } = lender(1);
    const result = await handle(scriptedPage([[DETECT_JS, [FOUND]]]), { env: LENT, free });
    assert.equal(
      result.error,
      'Free solves are unavailable right now. Add your own solver API key in Settings > Verification.',
    );
    assert.deepEqual(settled, [false]);
  });

  it('reports a page problem on a lent solve in its own words, since a key of their own would not fix it', async () => {
    const { free, settled } = lender(1);
    const page = scriptedPage([[DETECT_JS, [{ ...FOUND, sitekey: '' }]]]);
    const result = await handle(page, { env: LENT, free });
    assert.deepEqual([result.error, settled], ['No sitekey found for the challenge', [false]]);
  });

  it('counts a lent solve that timed out, since the solver may still finish and charge for it', async () => {
    stubFetch((url) => (url.endsWith('/createTask') ? json({ taskId: 't' }) : json({ status: 'processing' })));
    const { free, settled } = lender(1);
    const env = { ...LENT, OYA_CAPTCHA_TIMEOUT_MS: String(CAPTCHA_POLL_MS * 2) };
    const pending = handle(scriptedPage([[DETECT_JS, [FOUND]]]), { env, free });
    await advance(CAPTCHA_POLL_MS, 3);
    assert.deepEqual([(await pending).error, settled], ['CAPTCHA solve timed out', [true]]);
  });

  it('says a free solve does not cover hCaptcha, and does not count it', async () => {
    const calls = stubFetch(() => json({}));
    const { free, settled } = lender(1);
    const page = scriptedPage([[DETECT_JS, [{ ...FOUND, type: 'hcaptcha' }]]]);
    const result = await handle(page, { env: LENT, free });
    assert.equal(
      result.error,
      'Free solves do not cover hCaptcha. Add a CapSolver API key in Settings > Verification.',
    );
    assert.deepEqual([calls.length, settled], [0, [false]]);
  });
});

describe('applyTokenJS', () => {
  it('embeds the token and type as JSON strings', () => {
    const script = applyTokenJS('hcaptcha', 'a"b');
    assert.ok(script.includes('const token = "a\\"b"'));
    assert.ok(script.includes('const type = "hcaptcha"'));
  });
});
