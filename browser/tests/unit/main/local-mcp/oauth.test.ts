/**
 * The MCP port's sign-in over real HTTP: an app on this computer registers, the person is asked in
 * Oya's own window, and only their Connect, the right PKCE verifier and a fresh code yield the token.
 */
import { describe, it, before, after, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.OYA_MCP_PORT = String(40_000 + Math.floor(Math.random() * 20_000));
const BASE = `http://127.0.0.1:${process.env.OYA_MCP_PORT}`;
const { LocalMcp } = await import('../../../../src/main/local-mcp/server.ts');

/** A keychain that seals reversibly. */
const keychain = {
  isEncryptionAvailable: () => true,
  getSelectedStorageBackend: () => 'keychain',
  encryptString: (text: string) => Buffer.from(text),
  decryptString: (data: Buffer) => data.toString(),
};

/** Longer than the quiet period after a Cancel, so each test starts able to ask. */
const PAST_QUIET_MS = 600_000;
/** The app's own callback page. */
const REDIRECT = 'http://127.0.0.1:5555/callback';
/** A PKCE verifier and its S256 challenge. */
const VERIFIER = 'v'.repeat(43);
const S256 = createHash('sha256').update(VERIFIER).digest('base64url');

describe('LocalOAuth', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oya-oauth-'));
  /** The dialogs shown, and the button the person clicks next (1 is Connect). */
  const asked: any[] = [];
  let click = 1;
  const deps: any = {
    electron: { app: { getPath: () => dir }, safeStorage: keychain },
    control: { beginLocalCommand: async () => () => {} },
    commands: { runLocal: async () => ({ ok: true, data: { page: 'p' }, error: null }) },
    deepLinks: { ask: async (options: unknown) => (asked.push(options), { response: click }) },
    shell: { window: { show: () => {} } },
  };
  const mcp = new LocalMcp(deps);
  before(async () => {
    mock.timers.enable({ apis: ['Date'] });
    await mcp.start();
  });
  after(() => (mcp.stop(), mock.timers.reset(), fs.rmSync(dir, { recursive: true, force: true })));
  beforeEach(() => {
    mock.timers.tick(PAST_QUIET_MS);
    asked.length = 0;
    click = 1;
  });

  /** Registers an app; answers the HTTP response. */
  const register = (body: object, headers: Record<string, string> = {}) =>
    fetch(`${BASE}/register`, { method: 'POST', headers, body: JSON.stringify(body) });
  /** A registered app's client id. */
  const clientId = async (name = 'Orca') =>
    ((await (await register({ client_name: name, redirect_uris: [REDIRECT] })).json()) as any).client_id as string;
  /** Opens /authorize as the person's browser would, without following the redirect. */
  const authorize = (params: Record<string, string>, headers: Record<string, string> = {}) =>
    fetch(`${BASE}/authorize?${new URLSearchParams(params)}`, { redirect: 'manual', headers });
  /** A complete authorize request for `client_id`. */
  const request = (client_id: string) => ({
    ...{ client_id, redirect_uri: REDIRECT, response_type: 'code', state: 's1' },
    ...{ code_challenge: S256, code_challenge_method: 'S256' },
  });
  /** The code the person's Connect yields for `client_id`. */
  const codeFor = async (client_id: string) =>
    new URL((await authorize(request(client_id))).headers.get('location')!).searchParams.get('code')!;
  /** Exchanges a code at the token endpoint. */
  const exchange = (form: Record<string, string>) =>
    fetch(`${BASE}/token`, {
      method: 'POST',
      body: new URLSearchParams({ grant_type: 'authorization_code', ...form }),
    });
  /** A complete exchange for `client_id` and `code`. */
  const claim = (client_id: string, code: string) => ({
    client_id,
    code,
    redirect_uri: REDIRECT,
    code_verifier: VERIFIER,
  });

  it('tells a client without the token where to sign in, and still answers 401', async () => {
    const res = await fetch(`${BASE}/mcp`, { method: 'POST', body: '{}' });
    assert.equal(res.status, 401);
    const metadata = /resource_metadata="([^"]+)"/.exec(res.headers.get('www-authenticate')!)![1];
    const resource = (await (await fetch(metadata)).json()) as any;
    assert.equal(resource.resource, `${BASE}/mcp`);
    const server = (await (
      await fetch(`${resource.authorization_servers[0]}/.well-known/oauth-authorization-server`)
    ).json()) as any;
    assert.deepEqual(server.code_challenge_methods_supported, ['S256']);
    assert.equal(server.registration_endpoint, `${BASE}/register`);
  });

  it('gives the token to an app the person connects, and that token drives the browser', async () => {
    const id = await clientId();
    const res = await authorize(request(id));
    const back = new URL(res.headers.get('location')!);
    assert.equal(res.status, 302);
    assert.equal(back.origin + back.pathname, REDIRECT);
    assert.equal(back.searchParams.get('state'), 's1');
    const token = (await (await exchange(claim(id, back.searchParams.get('code')!))).json()) as any;
    assert.deepEqual(token, { access_token: mcp.token, token_type: 'Bearer' });
    const init = { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} };
    const headers = { Authorization: `Bearer ${token.access_token}` };
    assert.equal((await fetch(`${BASE}/mcp`, { method: 'POST', headers, body: JSON.stringify(init) })).status, 200);
  });

  it('shows the app name as an unchecked claim that cannot leave its quotes', async () => {
    await authorize(request(await clientId('Oya"\u202E\nBrowser')));
    assert.match(asked[0].detail!, /calls itself "OyaBrowser" is asking to connect\. Oya cannot check that name\./);
  });

  it('sends the app access_denied and no code when the person cancels', async () => {
    click = 0;
    const back = new URL((await authorize(request(await clientId()))).headers.get('location')!);
    assert.equal(back.searchParams.get('error'), 'access_denied');
    assert.equal(back.searchParams.get('code'), null);
  });

  it('asks nobody again for a while after an answer', async () => {
    const id = await clientId();
    await authorize(request(id));
    const res = await authorize(request(id));
    assert.equal(res.status, 400);
    assert.match(await res.text(), /not taking connection requests right now/);
    assert.equal(asked.length, 1);
  });

  it('refuses to register a return address that is not loopback on this computer', async () => {
    for (const uri of [
      'https://evil.example/callback',
      'http://localhost:5555/callback',
      'http://127.0.0.1.evil.example/',
    ])
      assert.equal((await register({ redirect_uris: [uri] })).status, 400, uri);
    assert.equal((await register({})).status, 400);
  });

  it('refuses a web page: registration with an Origin is forbidden', async () => {
    assert.equal((await register({ redirect_uris: [REDIRECT] }, { Origin: 'https://evil.example' })).status, 403);
  });

  it('asks nobody when a web page sent the browser to authorize, only when the app or the person did', async () => {
    const id = await clientId();
    for (const site of ['cross-site', 'same-site', 'same-origin']) {
      const res = await authorize(request(id), { 'Sec-Fetch-Site': site });
      assert.match(await res.text(), /did not come from an app on this computer/);
    }
    assert.equal((await authorize(request(id), { Origin: 'https://evil.example' })).status, 403);
    assert.equal(asked.length, 0);
    assert.equal((await authorize(request(id), { 'Sec-Fetch-Site': 'none' })).status, 302);
  });

  it('asks nobody for a client it did not register, an unregistered return address, or a request without S256', async () => {
    const id = await clientId();
    const cases: [Record<string, string>, RegExp][] = [
      [request(`${id}x`), /not registered/],
      [{ ...request(id), redirect_uri: 'http://127.0.0.1:6666/callback' }, /return address/],
      [{ ...request(id), code_challenge_method: 'plain' }, /incomplete/],
      [{ ...request(id), response_type: 'token' }, /incomplete/],
    ];
    for (const [params, said] of cases) {
      const res = await authorize(params);
      assert.equal(res.status, 400);
      assert.equal(res.headers.get('location'), null);
      assert.match(await res.text(), said);
    }
    assert.equal(asked.length, 0);
  });

  it('never repeats the request in a refusal page', async () => {
    const res = await authorize({ ...request('<script>x</script>'), state: '<b>y</b>' });
    assert.match(res.headers.get('content-type')!, /^text\/plain/);
    assert.doesNotMatch(await res.text(), /[<>]/);
  });

  it('gives no token for a wrong verifier, and the code is spent by the attempt', async () => {
    const id = await clientId();
    const code = await codeFor(id);
    const wrong = await exchange({ ...claim(id, code), code_verifier: 'w'.repeat(43) });
    assert.deepEqual([wrong.status, await wrong.json()], [400, { error: 'invalid_grant' }]);
    assert.equal((await exchange(claim(id, code))).status, 400);
  });

  it('gives no token for a code used twice, used by another client, or left past a minute', async () => {
    const id = await clientId();
    const once = await codeFor(id);
    assert.equal((await exchange(claim(id, once))).status, 200);
    assert.equal((await exchange(claim(id, once))).status, 400);
    mock.timers.tick(PAST_QUIET_MS);
    assert.equal((await exchange(claim(await clientId('Other'), await codeFor(id)))).status, 400);
    mock.timers.tick(PAST_QUIET_MS);
    const late = await codeFor(id);
    mock.timers.tick(60_000);
    assert.equal((await exchange(claim(id, late))).status, 400);
  });

  it('refuses a grant other than a code', async () => {
    const res = await exchange({ grant_type: 'refresh_token', refresh_token: 'x' });
    assert.deepEqual([res.status, await res.json()], [400, { error: 'unsupported_grant_type' }]);
  });
});
