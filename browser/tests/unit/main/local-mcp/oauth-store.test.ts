/** The sign-in's registrations and codes: only loopback return addresses, ids only this port signed, codes good once. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { OAuthCodes, clientOf, loopbackRedirect, register } from '../../../../src/main/local-mcp/oauth-store.ts';

const VERIFIER = 'v'.repeat(43);
const GRANT = { client: 'c', redirect: 'r', challenge: createHash('sha256').update(VERIFIER).digest('base64url') };

describe('oauth-store', () => {
  it('accepts only plain http return addresses on a loopback address', () => {
    for (const uri of ['http://127.0.0.1:1/callback', 'http://[::1]:1/cb?x=1']) assert.ok(loopbackRedirect(uri), uri);
    const refused = [
      ...['https://127.0.0.1/cb', 'http://localhost/cb', 'http://user@127.0.0.1/cb', 'http://127.0.0.1/cb#f'],
      ...['orca://cb', 'not a url', `http://127.0.0.1/${'a'.repeat(600)}`, 7],
    ];
    for (const uri of refused) assert.equal(loopbackRedirect(uri), false, String(uri));
  });

  it('reads back a registration from its id, with any key, after any restart', () => {
    const { client_id } = register({ client_name: 'Orca', redirect_uris: ['http://127.0.0.1:1/cb'] }, 'key') as any;
    assert.deepEqual(clientOf(client_id, 'key'), { name: 'Orca', redirects: ['http://127.0.0.1:1/cb'] });
  });

  it('knows no client whose id was changed, signed with another key, or made without one', () => {
    const { client_id } = register({ redirect_uris: ['http://127.0.0.1:1/cb'] }, 'key') as any;
    const forged = Buffer.from(JSON.stringify({ name: '', redirects: ['https://evil.example'] })).toString('base64url');
    assert.equal(clientOf(`${forged}.${client_id.split('.')[1]}`, 'key'), null);
    assert.equal(clientOf(client_id, 'other'), null);
    assert.equal(clientOf(client_id, ''), null);
    assert.equal(register({ redirect_uris: ['http://127.0.0.1:1/cb'] }, ''), null);
  });

  it('registers at most a few return addresses', () => {
    const many = Array.from({ length: 5 }, (_, i) => `http://127.0.0.1:${i + 1}/cb`);
    assert.equal(register({ redirect_uris: many }, 'key'), null);
  });

  it('redeems a code once, for the same client, return address and verifier', () => {
    const codes = new OAuthCodes();
    const claim = { client: 'c', redirect: 'r', verifier: VERIFIER };
    assert.equal(codes.redeem(codes.mint(GRANT), { ...claim, client: 'other' }), false);
    assert.equal(codes.redeem(codes.mint(GRANT), { ...claim, redirect: 'other' }), false);
    const code = codes.mint(GRANT);
    assert.equal(codes.redeem(code, claim), true);
    assert.equal(codes.redeem(code, claim), false);
  });
});
