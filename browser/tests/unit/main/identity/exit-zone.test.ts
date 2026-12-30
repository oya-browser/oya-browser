/**
 * Unit tests for src/main/identity/exit-zone.ts: a proxied persona's exit timezone is asked
 * through its own session, the proxy's auth challenge is answered with the
 * persona's credentials, and anything but a real IANA zone is no answer.
 * Electron's net is faked.
 */
import { describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { ExitZone } from '../../../../src/main/identity/exit-zone.ts';
import { EXIT_GEO_DEADLINES_MS } from '../../../../src/main/identity/constants.ts';

const PROXY = { host: 'gate.test', port: 8080, username: 'user-session-1', password: 'pw' };
let next: any;

/** A net.request that challenges for proxy auth, then plays its step: `next.steps[n]` for the nth request, else `next`. */
function fakeRequest(options: any): any {
  const req: any = new EventEmitter();
  req.options = options;
  req.abort = () => (req.aborted = true);
  const step = next.steps?.[next.requests.length] ?? next;
  req.end = () => setImmediate(() => play(req, step));
  next.requests.push(req);
  return req;
}

/** Plays one scripted exchange on `req`: the challenge, then silence, an error, or a response with `step.status`. */
function play(req: any, step: any) {
  req.emit(
    'login',
    { isProxy: true, host: PROXY.host },
    (username: string, password: string) => (req.credentials = [username, password]),
  );
  if (step.hang) return;
  if (step.error) return req.emit('error', step.error);
  const res: any = new EventEmitter();
  res.statusCode = step.status ?? 200;
  req.emit('response', res);
  res.emit('data', Buffer.from(step.raw ?? JSON.stringify(step.body)));
  res.emit('end');
}

/** Lets the scripted exchange (a setImmediate) and the promise chain behind it run. */
const settle = () => new Promise((done) => setImmediate(done));

describe('ExitZone', () => {
  const zone = new ExitZone({ net: { request: fakeRequest } });
  /** The zone asked through `ses` and `proxy`, at `url` when given. */
  const exitTimezone = (ses: any, proxy: any, url?: string) => zone.timezone(ses, proxy, url);

  it("answers the exit's zone, asked through the persona's session and answering its proxy's challenge", async () => {
    next = { requests: [], body: { ip: '203.0.113.9', timezone: 'America/Denver' } };
    const ses = {};
    assert.equal(await exitTimezone(ses, PROXY, 'https://geo.test/json'), 'America/Denver');
    const [req] = next.requests;
    assert.equal(req.options.session, ses);
    assert.equal(req.options.url, 'https://geo.test/json');
    assert.deepEqual(req.credentials, ['user-session-1', 'pw']);
  });

  it('gives no answer for a field that is not a timezone, or a body that is not JSON, without asking again', async () => {
    next = { requests: [], body: { timezone: 'Mars/Olympus' } };
    assert.equal(await exitTimezone({}, PROXY), null);
    assert.equal(next.requests.length, 1);
    next = { requests: [], body: { city: 'Denver' } };
    assert.equal(await exitTimezone({}, PROXY), null);
    next = { requests: [], raw: '<html>blocked</html>' };
    assert.equal(await exitTimezone({}, PROXY), null);
    assert.equal(next.requests.length, 1);
  });

  it('asks again after a status that is not a success, and answers the second reply', async () => {
    next = {
      requests: [],
      steps: [{ status: 429, body: { error: 'rate limited' } }, { body: { timezone: 'America/Denver' } }],
    };
    assert.equal(await exitTimezone({}, PROXY), 'America/Denver');
    assert.equal(next.requests.length, 2);
  });

  it('asks again after a network error, and answers the second reply', async () => {
    const refused = new Error('net::ERR_TUNNEL_CONNECTION_FAILED');
    next = { requests: [], steps: [{ error: refused }, { body: { timezone: 'America/Denver' } }] };
    assert.equal(await exitTimezone({}, PROXY), 'America/Denver');
    assert.equal(next.requests.length, 2);
  });

  it('ends a first attempt that never answers at its deadline, then answers the second reply', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    next = { requests: [], steps: [{ hang: true }, { body: { timezone: 'America/Denver' } }] };
    const asked = exitTimezone({}, PROXY);
    await settle();
    t.mock.timers.tick(EXIT_GEO_DEADLINES_MS[0]);
    assert.equal(await asked, 'America/Denver');
    assert.equal(next.requests[0].aborted, true);
  });

  it('gives up after the second attempt also times out, and never makes a third', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    next = { requests: [], hang: true };
    const asked = exitTimezone({}, PROXY);
    for (const ms of EXIT_GEO_DEADLINES_MS) {
      await settle();
      t.mock.timers.tick(ms);
    }
    assert.equal(await asked, null);
    assert.equal(next.requests.length, EXIT_GEO_DEADLINES_MS.length);
  });

  it("names each failed attempt's reason in the log, and never the address or the credentials", async () => {
    const logged = mock.method(console, 'error', () => {});
    next = {
      requests: [],
      steps: [{ status: 503, body: {} }, { error: new Error('net::ERR_PROXY_CONNECTION_FAILED') }],
    };
    assert.equal(await exitTimezone({}, PROXY, 'https://geo.test/json'), null);
    const lines = logged.mock.calls.map((call) => call.arguments.join(' '));
    logged.mock.restore();
    assert.match(lines[0], /attempt 1 failed: status 503/);
    assert.match(lines[1], /attempt 2 failed: net::ERR_PROXY_CONNECTION_FAILED/);
    assert.ok(lines.every((line) => !/geo\.test|user-session-1|pw\b/.test(line)));
  });
});
