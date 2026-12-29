/**
 * Unit tests for `oya.personas` (src/api/personas.ts) and its `profiles` alias.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { client, type Call } from '../support/fake-fetch.ts';

/** Every request answers 200 with `body`. */
const any = (body: unknown = {}) => client(new Proxy({}, { get: () => ({ body }) }));

/** The method, path and body of each call. */
const summary = (calls: Call[]) => calls.map((c) => [c.method, c.path, c.body]);

describe('oya.personas cookies', () => {
  it('exports a jar as stored or ready for Playwright, imports into one, and clears one', async () => {
    const { oya, calls } = any({ cookies: [{ name: 'sid' }], imported: 1 });
    assert.deepEqual(await oya.personas.cookies('p1'), [{ name: 'sid' }]);
    await oya.personas.cookies('p1', 'playwright');
    assert.equal((await oya.personas.importCookies('p2', [{ name: 'sid', value: 'v', domain: '.x.com' }])).imported, 1);
    await oya.personas.clearCookies('p2');
    assert.deepEqual(summary(calls), [
      ['GET', '/api/pool/cookies?persona=p1&format=json', undefined],
      ['GET', '/api/pool/cookies?persona=p1&format=playwright', undefined],
      ['PUT', '/api/pool/cookies?persona=p2', { cookies: [{ name: 'sid', value: 'v', domain: '.x.com' }] }],
      ['DELETE', '/api/pool/cookies?persona=p2', undefined],
    ]);
  });

  it("copies one persona's logins into another", async () => {
    const { oya, calls } = any({ cookies: [{ name: 'sid', value: 'v', domain: '.x.com' }], imported: 1 });
    assert.equal((await oya.personas.copyCookies('p1', 'p2')).imported, 1);
    assert.deepEqual(summary(calls), [
      ['GET', '/api/pool/cookies?persona=p1&format=json', undefined],
      ['PUT', '/api/pool/cookies?persona=p2', { cookies: [{ name: 'sid', value: 'v', domain: '.x.com' }] }],
    ]);
  });
});

describe('oya.personas', () => {
  it('reads, replaces and clears the guidance for a single profile', async () => {
    const agentInstructions = 'Summarize in English.\nInclude dates.';
    const { oya, calls } = any({ agentInstructions });
    assert.equal((await oya.profiles.get('p1')).agentInstructions, agentInstructions);
    await oya.personas.update('p1', { agentInstructions });
    await oya.profiles.update('p1', { agentInstructions: '' });
    assert.deepEqual(summary(calls), [
      ['GET', '/api/personas/p1', undefined],
      ['PUT', '/api/personas/p1', { agentInstructions }],
      ['PUT', '/api/personas/p1', { agentInstructions: '' }],
    ]);
  });

  it('unwraps the listing, the preview and a persona', async () => {
    const { oya } = any({ personas: [{ id: 'p1' }], fingerprint: { platform: 'Win32' } });
    assert.deepEqual(await oya.personas.list(), [{ id: 'p1' }]);
    assert.deepEqual(await oya.personas.preview({ platform: 'Win32' }), { platform: 'Win32' });
  });

  it('creates, updates, clones, pins and removes by id', async () => {
    const { oya, calls } = any();
    await oya.personas.get('p1');
    await oya.personas.create();
    await oya.personas.update('p1', { maxConcurrent: null });
    await oya.personas.clone('p1');
    await oya.personas.options();
    await oya.personas.pinProxy('p1', null);
    await oya.personas.remove('p1');
    assert.deepEqual(summary(calls), [
      ['GET', '/api/personas/p1', undefined],
      ['POST', '/api/personas', {}],
      ['PUT', '/api/personas/p1', { maxConcurrent: null }],
      ['POST', '/api/personas/p1/clone', {}],
      ['GET', '/api/personas/options', undefined],
      ['PUT', '/api/personas/p1/proxy', { proxyId: null }],
      ['DELETE', '/api/personas/p1', undefined],
    ]);
  });

  it('stores and clears factors and logins, scoping a clear to a domain', async () => {
    const { oya, calls } = any();
    await oya.personas.setMfa('p1', { type: 'totp', secret: 'S' });
    await oya.personas.clearMfa('p1');
    await oya.personas.clearMfa('p1', 'a b.com');
    await oya.personas.setCredentials('p1', { domain: 'x.com', username: 'u', password: 'pw' });
    await oya.personas.credentials('p1');
    await oya.personas.clearCredentials('p1', 'x.com');
    assert.deepEqual(summary(calls), [
      ['PUT', '/api/personas/p1/mfa', { type: 'totp', secret: 'S' }],
      ['DELETE', '/api/personas/p1/mfa', undefined],
      ['DELETE', '/api/personas/p1/mfa?domain=a%20b.com', undefined],
      ['PUT', '/api/personas/p1/credentials', { domain: 'x.com', username: 'u', password: 'pw' }],
      ['GET', '/api/personas/p1/credentials', undefined],
      ['DELETE', '/api/personas/p1/credentials?domain=x.com', undefined],
    ]);
  });

  it('profiles is the same object as personas', () => {
    const { oya } = any();
    assert.equal(oya.profiles, oya.personas);
  });
});

describe('oya.profiles.use', () => {
  it('asks for the profile by name and returns its details with whether it was created', async () => {
    const { oya, calls } = any({ id: 'n-1', name: 'payer-portal', created: true });
    const profile = await oya.profiles.use('payer-portal');
    assert.deepEqual([profile.id, profile.name, profile.created], ['n-1', 'payer-portal', true]);
    assert.deepEqual(summary(calls), [['POST', '/api/personas/use', { name: 'payer-portal' }]]);
  });

  it('carries each call about the profile as a method that hits the same path as the id-first call', async () => {
    const login = { domain: 'x.com', username: 'u', password: 'p' };
    const handle = any({ id: 'n-1', created: false, cookies: [] });
    const profile = await handle.oya.profiles.use('payer-portal');
    await profile.setCredentials(login);
    await profile.credentials();
    await profile.clearCredentials('x.com');
    await profile.setMfa({ type: 'totp', secret: 's' });
    await profile.clearMfa();
    await profile.cookies('playwright');
    await profile.importCookies([]);
    await profile.clearCookies();
    await profile.pinProxy(null);
    await profile.update({ name: 'renamed' });
    await profile.remove();
    const byId = any({ cookies: [] });
    await byId.oya.personas.setCredentials('n-1', login);
    await byId.oya.personas.credentials('n-1');
    await byId.oya.personas.clearCredentials('n-1', 'x.com');
    await byId.oya.personas.setMfa('n-1', { type: 'totp', secret: 's' });
    await byId.oya.personas.clearMfa('n-1');
    await byId.oya.personas.cookies('n-1', 'playwright');
    await byId.oya.personas.importCookies('n-1', []);
    await byId.oya.personas.clearCookies('n-1');
    await byId.oya.personas.pinProxy('n-1', null);
    await byId.oya.personas.update('n-1', { name: 'renamed' });
    await byId.oya.personas.remove('n-1');
    assert.deepEqual(summary(handle.calls).slice(1), summary(byId.calls));
  });

  it('is the same call under the personas name', async () => {
    const { oya } = any({});
    assert.equal(oya.personas.use, oya.profiles.use);
  });
});
