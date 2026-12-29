/**
 * Unit tests for the persona REST routes (routes.ts, which mounts
 * persona-routes.ts and site-routes.ts over route-support.ts), called
 * in-process: ownership answers 404, the device can never be edited, and
 * secrets are write-only.
 */
import { describe, it, before, after, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { ownDataDir } from '../../support/data-dir.ts';

ownDataDir('oya-persona-routes-');
const { control } = await import('../../../../src/modules/control/service.ts');
const { personaRoutes } = await import('../../../../src/modules/personas/routes.ts');
const proxyStore = await import('../../../../src/modules/proxies/store.ts');
const { Proxy } = await import('../../../../src/modules/proxies/proxy.ts');
const credentials = await import('../../../../src/modules/personas/credentials.ts');
const mfa = await import('../../../../src/modules/challenges/mfa.ts');
const { recent, fingerprint } = await import('../../../../src/platform/audit.ts');
const { allowKey, callRoute, scriptedBrowser } = await import('../../support/agent.ts');
const { personaService } = await import('../../support/personas.ts');

const KEY = 'persona-routes-key';
const OTHER = 'persona-routes-other';
let forget: (() => void)[] = [];
let service;
let router;

/** Calls the router as `key` (KEY unless given). */
const call = (method: string, url: string, body?: any, key = KEY) => callRoute(router, { method, url, body, key });
/** The newest audit record for an action. */
const lastAudit = (action: string) => recent({ action })[0];

describe('persona routes', () => {
  before(() => (forget = [allowKey(KEY), allowKey(OTHER)]));
  after(() => forget.forEach((f) => f()));
  beforeEach(() => {
    mock.method(console, 'log', () => {});
    ({ service } = personaService());
    router = personaRoutes(service);
    proxyStore.proxies.clear();
    proxyStore.assignments.clear();
    credentials.reset();
    mfa.reset();
  });

  it('refuses a caller without an API key', async () => {
    assert.equal((await callRoute(personaRoutes(service), { url: '/personas' })).status, 401);
  });

  it("lists the caller's personas, the default included, described without seeds", async () => {
    const res = await call('GET', '/personas');
    assert.equal(res.status, 200);
    assert.deepEqual(
      res.body.personas.map((p) => p.isDefault),
      [true],
    );
    assert.equal('seed' in res.body.personas[0], false);
    assert.ok(res.body.personas[0].fingerprint.platform);
  });

  it('answers a named profile with created true the first time and false after, auditing only the creation', async () => {
    const first = await call('POST', '/personas/use', { name: 'payer-portal' });
    assert.deepEqual([first.status, first.body.created, first.body.name], [200, true, 'payer-portal']);
    assert.equal('seed' in first.body, false);
    assert.equal(lastAudit('persona.create').target_id, first.body.id);
    const audits = recent({ action: 'persona.create' }).length;
    const again = await call('POST', '/personas/use', { name: 'payer-portal' });
    assert.deepEqual([again.status, again.body.created, again.body.id], [200, false, first.body.id]);
    assert.equal(recent({ action: 'persona.create' }).length, audits);
  });

  it('refuses a named profile request it cannot honour, with the code and the copy', async () => {
    const empty = await call('POST', '/personas/use', { name: ' ' });
    assert.deepEqual([empty.status, empty.body.code], [400, 'invalid_request']);
    assert.equal(empty.body.error, 'Profile names are 1-100 characters');
    const reserved = await call('POST', '/personas/use', { name: 'Auto' });
    assert.equal(reserved.body.error, 'The profile names default and auto are reserved');
    const extra = await call('POST', '/personas/use', { name: 'a', prefs: {} });
    assert.deepEqual([extra.status, extra.body.error], [400, 'Unknown field: prefs']);
    assert.equal((await callRoute(router, { method: 'POST', url: '/personas/use', body: { name: 'a' } })).status, 401);
  });

  it('answers 409 for a name two profiles share, naming both', async () => {
    const ids = [service.create(KEY, { name: 'dup' }).id, service.create(KEY, { name: 'dup' }).id];
    const res = await call('POST', '/personas/use', { name: 'dup' });
    assert.deepEqual([res.status, res.body.code], [409, 'profile_name_conflict']);
    assert.ok(ids.every((id) => res.body.error.includes(id)));
  });

  it('serves the device choices a persona may make', async () => {
    const res = await call('GET', '/personas/options');
    assert.ok(res.body.platforms.includes('MacIntel'));
  });

  it('previews a fingerprint without creating a persona', async () => {
    const res = await call('POST', '/personas/preview', { prefs: { platform: 'MacIntel' } });
    assert.equal(res.body.fingerprint.platform, 'MacIntel');
    assert.equal(service.list(KEY).length, 1);
  });

  it('refuses a preview or creation that asks for a device not offered, with a 400', async () => {
    for (const url of ['/personas/preview', '/personas']) {
      const res = await call('POST', url, { prefs: { timezone: 'Mars/Olympus' } });
      assert.equal(res.status, 400);
      assert.match(res.body.error, /timezone "Mars\/Olympus" is not offered/);
    }
    assert.equal(service.list(KEY).length, 1);
  });

  it('creates a persona with the device asked for, answers 201 and audits it', async () => {
    const res = await call('POST', '/personas', {
      name: 'Work',
      prefs: { platform: 'Linux x86_64' },
      maxConcurrent: 3,
    });
    assert.equal(res.status, 201);
    assert.deepEqual(
      [res.body.name, res.body.prefs, res.body.maxConcurrent],
      ['Work', { platform: 'Linux x86_64' }, 3],
    );
    assert.equal(res.body.fingerprint.platform, 'Linux x86_64');
    assert.equal(lastAudit('persona.create').target_id, res.body.id);
  });

  it('reads one persona, and answers 404 for one the caller does not own', async () => {
    const p = service.create(KEY);
    assert.equal((await call('GET', `/personas/${p.id}`)).body.id, p.id);
    const theirs = await call('GET', `/personas/${p.id}`, undefined, OTHER);
    assert.deepEqual([theirs.status, theirs.body], [404, { error: 'No such persona' }]);
  });

  it('changes the name, cap and proxy', async () => {
    const p = service.create(KEY);
    const res = await call('PUT', `/personas/${p.id}`, { name: 'New', maxConcurrent: 4 });
    assert.deepEqual([res.status, res.body.name, res.body.maxConcurrent], [200, 'New', 4]);
    assert.deepEqual(lastAudit('persona.update').meta, { fields: ['name', 'maxConcurrent'] });
  });

  it("changes a persona's language, and refuses one it does not offer with a 400", async () => {
    const p = service.create(KEY);
    const ok = await call('PUT', `/personas/${p.id}`, { locale: 'de-DE' });
    assert.deepEqual([ok.status, ok.body.fingerprint.locale], [200, 'de-DE']);
    const bad = await call('PUT', `/personas/${p.id}`, { locale: 'xx-YY' });
    assert.equal(bad.status, 400);
    assert.match(bad.body.error, /locale "xx-YY" is not offered/);
  });

  it('round trips guidance only in owned detail and the edit response, keeping lists, audits and clones clean', async () => {
    const url = '/personas/' + service.create(KEY).id;
    const text = 'Use daily totals.\nConfirm each result.';
    const saved = await call('PUT', url, { name: 'Totals', agentInstructions: text });
    assert.equal(saved.body.agentInstructions, text);
    assert.equal((await call('GET', url)).body.agentInstructions, text);
    assert.equal((await call('GET', url, undefined, OTHER)).status, 404);
    assert.equal((await call('PUT', url, { agentInstructions: 'changed' }, OTHER)).status, 404);
    assert.doesNotMatch(JSON.stringify(lastAudit('persona.update')), /daily totals/);
    assert.doesNotMatch(JSON.stringify((await call('GET', '/personas')).body), /agentInstructions|daily totals/);
    const clone = await call('POST', url + '/clone', {});
    assert.equal((await call('GET', '/personas/' + clone.body.id)).body.agentInstructions, '');
    assert.equal((await call('GET', url)).body.agentInstructions, text);
    await call('PUT', url, { agentInstructions: '  ' });
    assert.equal((await call('GET', url)).body.agentInstructions, '');
  });

  it('lets scoped administrators alone read and edit private guidance in profile detail', async () => {
    const url = '/personas/' + service.create(KEY).id;
    const admin = (await control().credential(KEY, { role: 'administrator' })).token;
    const change = { agentInstructions: 'Check the total.' };
    assert.equal((await call('PUT', url, change, admin)).status, 200);
    const { agentInstructions, ...detail } = (await call('GET', url, undefined, admin)).body;
    assert.equal(agentInstructions, change.agentInstructions);
    const read = mock.method(service, 'instructions');
    for (const role of ['operator', 'viewer']) {
      const { token } = await control().credential(KEY, { role });
      assert.deepEqual((await call('GET', url, undefined, token)).body, detail);
      assert.equal((await call('PUT', url, change, token)).status, 403);
    }
    assert.equal(read.mock.callCount(), 0);
  });

  it('rejects non-text and oversized guidance without changing another field or echoing the value', async () => {
    const p = service.create(KEY, { name: 'Before' });
    for (const agentInstructions of [false, null, ['private'], 'private'.repeat(600)]) {
      const res = await call('PUT', '/personas/' + p.id, { name: 'After', agentInstructions });
      assert.equal(res.status, 400);
      assert.doesNotMatch(JSON.stringify(res.body), /private/);
      assert.equal(p.name, 'Before');
    }
  });

  it('refuses an update touching the device or identity, naming the fields, with a 400', async () => {
    const p = service.create(KEY);
    const seed = p.seed;
    const res = await call('PUT', `/personas/${p.id}`, { name: 'x', seed: 1, prefs: {}, fingerprint: {} });
    assert.equal(res.status, 400);
    assert.match(
      res.body.error,
      /^seed, prefs, fingerprint cannot change after creation: .* Clone it for a different device\.$/,
    );
    assert.deepEqual([p.seed, p.name], [seed, p.id]);
  });

  it("answers 404 for an update to another key's persona", async () => {
    const p = service.create(OTHER);
    assert.equal((await call('PUT', `/personas/${p.id}`, { name: 'x' })).status, 404);
  });

  it('clones a persona onto a fresh seed and answers 201', async () => {
    const p = service.create(KEY, { prefs: { platform: 'MacIntel' } });
    const res = await call('POST', `/personas/${p.id}/clone`, { name: 'Twin' });
    assert.equal(res.status, 201);
    assert.deepEqual([res.body.name, res.body.prefs], ['Twin', { platform: 'MacIntel' }]);
    assert.notEqual(res.body.id, p.id);
    assert.deepEqual(lastAudit('persona.create').meta, { name: 'Twin', clonedFrom: p.id });
  });

  it("answers 404 when cloning another key's persona", async () => {
    const p = service.create(OTHER);
    assert.equal((await call('POST', `/personas/${p.id}/clone`, {})).status, 404);
  });

  it("pins a persona to one of the caller's proxies, and unpins it", async () => {
    const p = service.create(KEY);
    proxyStore.proxies.set('px-mine', new Proxy({ id: 'px-mine', owner: fingerprint(KEY), sealed: 'x' }));
    const pinned = await call('PUT', `/personas/${p.id}/proxy`, { proxyId: 'px-mine' });
    assert.deepEqual([pinned.body.ok, pinned.body.proxy.id], [true, 'px-mine']);
    const unpinned = await call('PUT', `/personas/${p.id}/proxy`, { proxyId: null });
    assert.deepEqual(unpinned.body, { ok: true, proxy: null });
  });

  it("refuses to pin to another key's proxy, or one that does not exist, with a 404", async () => {
    const p = service.create(KEY);
    proxyStore.proxies.set('px-theirs', new Proxy({ id: 'px-theirs', owner: fingerprint(OTHER), sealed: 'x' }));
    for (const proxyId of ['px-theirs', 'px-missing']) {
      const res = await call('PUT', `/personas/${p.id}/proxy`, { proxyId });
      assert.deepEqual([res.status, res.body], [404, { error: 'No such proxy' }]);
    }
  });

  it("answers 404 when pinning another key's persona", async () => {
    const p = service.create(OTHER);
    assert.equal((await call('PUT', `/personas/${p.id}/proxy`, { proxyId: null })).status, 404);
  });

  it('deletes a persona and audits it', async () => {
    const p = service.create(KEY);
    const res = await call('DELETE', `/personas/${p.id}`);
    assert.deepEqual(res.body, { ok: true });
    assert.equal(service.get(KEY, p.id), null);
    assert.equal(lastAudit('persona.delete').target_id, p.id);
  });

  it('refuses to delete the default persona, and answers 404 for a missing one', async () => {
    const d = service.defaultFor(KEY);
    const res = await call('DELETE', `/personas/${d.id}`);
    assert.deepEqual([res.status, res.body.error], [400, 'The default persona cannot be deleted']);
    assert.equal((await call('DELETE', '/personas/p-missing')).status, 404);
  });
});

describe('persona site routes', () => {
  before(() => (forget = [allowKey(KEY), allowKey(OTHER)]));
  after(() => forget.forEach((f) => f()));
  beforeEach(() => {
    mock.method(console, 'log', () => {});
    ({ service } = personaService());
    router = personaRoutes(service);
    credentials.reset();
    mfa.reset();
  });

  it('stores a site login and answers with the username, never the password', async () => {
    const p = service.create(KEY);
    const res = await call('PUT', `/personas/${p.id}/credentials`, {
      domain: 'https://www.a.com',
      username: 'me',
      password: 'pw',
    });
    assert.deepEqual(res.body, { configured: true, domain: 'a.com', username: 'me' });
    assert.deepEqual(lastAudit('credentials.configure').meta, { domain: 'a.com', username: 'me' });
    assert.doesNotMatch(JSON.stringify(recent({})), /"pw"/);
  });

  it('lists which portals have a second factor, by kind, never the secret', async () => {
    const p = service.create(KEY);
    await mfa.set(p.id, { type: 'totp', secret: 'JBSWY3DPEHPK3PXP' }, 'portal.example.net');
    const res = await call('GET', `/personas/${p.id}/mfa`);
    // configured is the persona-wide default; a factor filed against one portal is a site.
    assert.deepEqual(res.body, { configured: false, sites: [{ domain: 'portal.example.net', type: 'totp' }] });
    assert.doesNotMatch(JSON.stringify(res.body), /JBSWY3DPEHPK3PXP/);
  });

  it("imports a password export into the calling browser's persona, answering counts only", async () => {
    const browser = scriptedBrowser('b-import', KEY);
    try {
      const entries = [{ url: 'https://a.com', username: 'me', password: 'pw' }];
      const res = await call('POST', '/browsers/b-import/credentials/import', { entries });
      assert.deepEqual(res.body, { imported: 1, skipped: 0 });
      assert.equal(credentials.lookup('p-1', 'a.com')?.username, 'me');
      assert.deepEqual(lastAudit('credentials.import').meta, { imported: 1, skipped: 0 });
      assert.doesNotMatch(JSON.stringify(recent({})), /"pw"/);
    } finally {
      browser.disconnect();
    }
  });

  it("refuses a password import into another key's browser, or one that is not a list", async () => {
    const browser = scriptedBrowser('b-import', KEY);
    try {
      const entries = [{ url: 'https://a.com', username: 'me', password: 'pw' }];
      assert.equal((await call('POST', '/browsers/b-import/credentials/import', { entries }, OTHER)).status, 404);
      assert.equal((await call('POST', '/browsers/b-import/credentials/import', { entries: 'x' })).status, 400);
      assert.equal(credentials.lookup('p-1', 'a.com'), null);
    } finally {
      browser.disconnect();
    }
  });

  it('lists site logins by username only', async () => {
    const p = service.create(KEY);
    credentials.set(p.id, 'a.com', { username: 'me', password: 'pw' });
    const res = await call('GET', `/personas/${p.id}/credentials`);
    assert.deepEqual(res.body, { credentials: [{ domain: 'a.com', username: 'me' }] });
  });

  it('forgets the login for one site, and requires the domain', async () => {
    const p = service.create(KEY);
    credentials.set(p.id, 'a.com', { username: 'me', password: 'pw' });
    assert.deepEqual((await call('DELETE', `/personas/${p.id}/credentials?domain=a.com`)).body, { ok: true });
    assert.deepEqual((await call('DELETE', `/personas/${p.id}/credentials?domain=a.com`)).body, { ok: false });
    const missing = await call('DELETE', `/personas/${p.id}/credentials`);
    assert.deepEqual([missing.status, missing.body.error], [400, 'a domain query parameter is required']);
  });

  it("answers 404 for the credentials of another key's persona", async () => {
    const p = service.create(OTHER);
    assert.equal((await call('GET', `/personas/${p.id}/credentials`)).status, 404);
    assert.equal((await call('PUT', `/personas/${p.id}/credentials`, {})).status, 404);
    assert.equal((await call('DELETE', `/personas/${p.id}/credentials?domain=a.com`)).status, 404);
  });

  it('configures a second factor for one site without echoing the secret', async () => {
    const p = service.create(KEY);
    const res = await call('PUT', `/personas/${p.id}/mfa`, {
      type: 'totp',
      secret: 'JBSWY3DPEHPK3PXP',
      domain: 'www.a.com',
    });
    assert.equal(res.status, 200);
    assert.doesNotMatch(JSON.stringify(res.body), /JBSWY3DPEHPK3PXP/);
    assert.deepEqual(lastAudit('mfa.configure').meta, { type: 'totp', domain: 'a.com' });
  });

  it('refuses a second factor for a domain that is not a hostname', async () => {
    const p = service.create(KEY);
    const res = await call('PUT', `/personas/${p.id}/mfa`, { type: 'totp', secret: 'x', domain: 'a b' });
    assert.deepEqual([res.status, res.body.error], [400, 'domain is not a hostname']);
  });

  it('clears a second factor, for one site or persona-wide, and refuses an invalid domain without wiping the default', async () => {
    const p = service.create(KEY);
    await mfa.set(p.id, { type: 'totp', secret: 'JBSWY3DPEHPK3PXP' }, null);
    for (const bad of ['?domain=not%20a%20host', '?domain=']) {
      const res = await call('DELETE', `/personas/${p.id}/mfa${bad}`);
      assert.deepEqual([res.status, res.body.error], [400, 'domain is not a hostname']);
    }
    const repeated = await callRoute(router, {
      method: 'DELETE',
      url: `/personas/${p.id}/mfa`,
      key: KEY,
      extra: { query: { domain: ['a.com', 'b.com'] } },
    });
    assert.deepEqual([repeated.status, repeated.body.error], [400, 'domain is not a hostname']);
    assert.equal(mfa.describe(p.id).configured, true, 'default MFA factor stays intact');
    assert.deepEqual((await call('DELETE', `/personas/${p.id}/mfa?domain=a.com`)).body, { ok: true });
    assert.deepEqual(lastAudit('mfa.clear').meta, { domain: 'a.com' });
    await call('DELETE', `/personas/${p.id}/mfa`);
    assert.deepEqual(lastAudit('mfa.clear').meta, { domain: null });
    assert.equal(mfa.describe(p.id).configured, false);
  });

  it("answers 404 for the second factor of another key's persona", async () => {
    const p = service.create(OTHER);
    assert.equal((await call('PUT', `/personas/${p.id}/mfa`, { type: 'totp', secret: 'x' })).status, 404);
    assert.equal((await call('DELETE', `/personas/${p.id}/mfa`)).status, 404);
  });
});
