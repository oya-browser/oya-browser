/**
 * Unit tests for the external CAPTCHA solver: its settings, the create-then-poll
 * exchange with CapSolver and 2Captcha through a stubbed fetch, and every way a solve fails.
 */
import { describe, it, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { CAPTCHA_POLL_MS, CAPTCHA_V3_MIN_SCORE } from '../../../../src/modules/challenges/constants.ts';
import { Status } from '../../../../src/platform/http-status.ts';
import { advance, json, stubFetch, text } from '../../support/http.ts';

// The poll loop sleeps through timers/promises, whose binding is fixed when
// first imported: importing with the clock mocked lets mock.timers drive it.
mock.timers.enable({ apis: ['setTimeout'] });
const { isConfigured, solveExternally } = await import('../../../../src/modules/challenges/captcha-solver.ts');
mock.timers.reset();

/** Solver settings with a key. */
const ENV = { OYA_CAPTCHA_API_KEY: 'cap-key' };
/** The same key, with 2Captcha chosen. */
const TWO = { ...ENV, OYA_CAPTCHA_PROVIDER: '2captcha' };
/** The page being solved. */
const PAGE = 'https://site.example/login';

/** Answers createTask with a task id, then each poll with the next of `polls`. */
function solver(polls: any[]) {
  return stubFetch((url) => (url.endsWith('/createTask') ? json({ taskId: 't-1' }) : json(polls.shift())));
}

describe('isConfigured', () => {
  it('is true only with an API key', () => {
    assert.equal(isConfigured(ENV), true);
    assert.equal(isConfigured({}), false);
  });
});

describe('solveExternally', () => {
  beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'Date'] }));
  afterEach(() => {
    mock.timers.reset();
    mock.restoreAll();
  });

  it('creates a task for the challenge and polls until the token is ready', async () => {
    const calls = solver([{ status: 'processing' }, { status: 'ready', solution: { token: 'tok' } }]);
    const pending = solveExternally('turnstile', 'site-key', PAGE, ENV);
    await advance(CAPTCHA_POLL_MS, 2);
    assert.deepEqual(await pending, { token: 'tok' });
    assert.deepEqual(JSON.parse(calls[0].init.body), {
      clientKey: 'cap-key',
      task: { type: 'AntiTurnstileTaskProxyLess', websiteURL: PAGE, websiteKey: 'site-key' },
    });
    assert.deepEqual(JSON.parse(calls[1].init.body), { clientKey: 'cap-key', taskId: 't-1' });
  });

  it('maps each challenge type to its task, reCAPTCHA v2 by default', async () => {
    for (const [type, task] of [
      ['hcaptcha', 'HCaptchaTaskProxyLess'],
      ['recaptcha_v3', 'ReCaptchaV3TaskProxyLess'],
      ['recaptcha_v2', 'ReCaptchaV2TaskProxyLess'],
      ['toString', 'ReCaptchaV2TaskProxyLess'],
    ]) {
      const calls = solver([{ status: 'ready', solution: { gRecaptchaResponse: 'g' } }]);
      const pending = solveExternally(type, 'k', PAGE, ENV);
      await advance(CAPTCHA_POLL_MS);
      assert.deepEqual(await pending, { token: 'g' });
      assert.equal(JSON.parse(calls[0].init.body).task.type, task, type);
      mock.restoreAll();
    }
  });

  it('refuses an unknown provider, a missing key and a missing sitekey before calling out', async () => {
    const calls = solver([]);
    await assert.rejects(solveExternally('turnstile', 'k', PAGE, { ...ENV, OYA_CAPTCHA_PROVIDER: 'nope' }), {
      status: Status.BAD_REQUEST,
      message: 'Unknown CAPTCHA solver: nope. Use capsolver or 2captcha.',
    });
    await assert.rejects(solveExternally('turnstile', 'k', PAGE, {}), {
      status: Status.CONFLICT,
      message: 'No solver API key saved. Add it in Settings > Verification, or set OYA_CAPTCHA_API_KEY.',
    });
    await assert.rejects(solveExternally('turnstile', null, PAGE, ENV), {
      status: Status.UNPROCESSABLE,
      message: 'No sitekey found for the challenge',
    });
    assert.equal(calls.length, 0);
  });

  it('fails when the solver returns no task id', async () => {
    stubFetch(() => json({}));
    await assert.rejects(solveExternally('turnstile', 'k', PAGE, ENV), {
      message: 'capsolver did not return a task id',
    });
  });

  it('fails naming the provider when it answers with an error status', async () => {
    stubFetch(() => json({}, 500));
    await assert.rejects(solveExternally('turnstile', 'k', PAGE, ENV), { message: 'capsolver returned 500' });
  });

  it('passes on the solver’s own failure reason', async () => {
    solver([{ status: 'failed', errorDescription: 'bad sitekey' }]);
    const pending = assert.rejects(solveExternally('turnstile', 'k', PAGE, ENV), { message: 'bad sitekey' });
    await advance(CAPTCHA_POLL_MS);
    await pending;
  });

  it('sends a 2Captcha solve to 2Captcha, in its own task names, and returns its token', async () => {
    const calls = solver([
      { errorId: 0, status: 'processing' },
      { errorId: 0, status: 'ready', solution: { token: 'tok' } },
    ]);
    const pending = solveExternally('turnstile', 'site-key', PAGE, TWO);
    await advance(CAPTCHA_POLL_MS, 2);
    assert.deepEqual(await pending, { token: 'tok' });
    assert.deepEqual(
      calls.map((c) => c.url),
      [
        'https://api.2captcha.com/createTask',
        'https://api.2captcha.com/getTaskResult',
        'https://api.2captcha.com/getTaskResult',
      ],
    );
    assert.deepEqual(JSON.parse(calls[0].init.body), {
      clientKey: 'cap-key',
      task: { type: 'TurnstileTaskProxyless', websiteURL: PAGE, websiteKey: 'site-key' },
    });
    assert.deepEqual(JSON.parse(calls[1].init.body), { clientKey: 'cap-key', taskId: 't-1' });
  });

  it('asks 2Captcha for reCAPTCHA v2 by default, and for v3 with the score it requires', async () => {
    for (const [type, task] of [
      ['recaptcha_v2', { type: 'RecaptchaV2TaskProxyless' }],
      ['toString', { type: 'RecaptchaV2TaskProxyless' }],
      ['recaptcha_v3', { type: 'RecaptchaV3TaskProxyless', minScore: CAPTCHA_V3_MIN_SCORE }],
    ] as const) {
      const calls = solver([{ status: 'ready', solution: { gRecaptchaResponse: 'g' } }]);
      const pending = solveExternally(type, 'k', PAGE, TWO);
      await advance(CAPTCHA_POLL_MS);
      assert.deepEqual(await pending, { token: 'g' });
      assert.deepEqual(JSON.parse(calls[0].init.body).task, { ...task, websiteURL: PAGE, websiteKey: 'k' }, type);
      mock.restoreAll();
    }
  });

  it('refuses hCaptcha on 2Captcha, which has no such task, without sending or paying for anything', async () => {
    const calls = solver([]);
    await assert.rejects(solveExternally('hcaptcha', 'k', PAGE, TWO), {
      status: Status.UNPROCESSABLE,
      message: '2Captcha does not solve hCaptcha. Choose CapSolver in Settings > Verification.',
    });
    assert.equal(calls.length, 0);
  });

  it('says 2Captcha rejected the key, and that CapSolver refused the key or the balance, since its one code covers both', async () => {
    for (const [env, body, status, message] of [
      [
        TWO,
        { errorId: 1, errorCode: 'ERROR_KEY_DOES_NOT_EXIST' },
        200,
        '2Captcha rejected the API key. Check it in Settings > Verification.',
      ],
      [
        ENV,
        { errorId: 1, errorCode: 'ERROR_KEY_DENIED_ACCESS' },
        401,
        'CapSolver refused the API key: it is wrong, unused for 60 days, or the account has no balance. Check the key and balance in your CapSolver account.',
      ],
    ] as const) {
      stubFetch(() => json(body, status));
      await assert.rejects(solveExternally('turnstile', 'k', PAGE, env), { status: Status.CONFLICT, message });
      mock.restoreAll();
    }
  });

  it('says the account has no balance, naming the solver, when a poll reports it', async () => {
    solver([{ errorId: 10, errorCode: 'ERROR_ZERO_BALANCE' }]);
    const pending = assert.rejects(solveExternally('turnstile', 'k', PAGE, TWO), {
      status: Status.CONFLICT,
      message: '2Captcha has no balance left. Top up your 2Captcha account, then try again.',
    });
    await advance(CAPTCHA_POLL_MS);
    await pending;
  });

  it('passes on any other refusal in the solver’s words, even beside an error status, or its code when it gives no words', async () => {
    stubFetch(() =>
      json({ errorId: 1, errorCode: 'ERROR_CAPTCHA_UNSOLVABLE', errorDescription: 'Workers could not solve' }, 400),
    );
    await assert.rejects(solveExternally('turnstile', 'k', PAGE, ENV), {
      status: Status.BAD_GATEWAY,
      message: 'Workers could not solve',
    });
    mock.restoreAll();
    stubFetch(() => json({ errorId: 12, errorCode: 'ERROR_CAPTCHA_UNSOLVABLE' }));
    await assert.rejects(solveExternally('turnstile', 'k', PAGE, TWO), { message: 'ERROR_CAPTCHA_UNSOLVABLE' });
    mock.restoreAll();
    stubFetch(() => json({ errorId: 1 }));
    await assert.rejects(solveExternally('turnstile', 'k', PAGE, TWO), { message: 'solver failed' });
  });

  it('fails at once on an answer it cannot read, even with a 200, instead of polling it to the timeout', async () => {
    for (const body of ['<html>Maintenance</html>', 'null']) {
      stubFetch(() => text(body));
      await assert.rejects(solveExternally('turnstile', 'k', PAGE, ENV), {
        message: 'capsolver returned an unreadable answer',
      });
      mock.restoreAll();
    }
  });

  it('sends the solver the page’s address without its query or fragment, which can hold a token', async () => {
    const calls = stubFetch((url) =>
      url.endsWith('/createTask') ? json({ taskId: 't' }) : json({ status: 'ready', solution: { token: 'tok' } }),
    );
    const solving = solveExternally('turnstile', 'k', 'https://site.example/reset?token=secret#frag', ENV);
    await advance(CAPTCHA_POLL_MS);
    await solving;
    assert.equal(JSON.parse(calls[0].init.body).task.websiteURL, 'https://site.example/reset');
  });

  it('names the provider and status when an error answer is not JSON at all', async () => {
    stubFetch(() => text('<html>Bad gateway</html>', 502));
    await assert.rejects(solveExternally('turnstile', 'k', PAGE, ENV), { message: 'capsolver returned 502' });
  });

  it('times out with 504 after the configured window', async () => {
    solver(Array.from({ length: 5 }, () => ({ status: 'processing' })));
    const env = { ...ENV, OYA_CAPTCHA_TIMEOUT_MS: String(CAPTCHA_POLL_MS * 2) };
    const pending = assert.rejects(solveExternally('turnstile', 'k', PAGE, env), {
      status: Status.GATEWAY_TIMEOUT,
      message: 'CAPTCHA solve timed out',
    });
    await advance(CAPTCHA_POLL_MS, 2);
    await pending;
  });
});
