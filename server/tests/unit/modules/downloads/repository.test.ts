/** Interrupted desktop updates must never displace an installed, complete bundle. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { installedVersion, installBundle } from '../../../../src/modules/downloads/repository.ts';
import { sample } from './sample.ts';

/** Each case owns a fresh, offline downloads directory and disposable release data. */
function downloads(t) {
  const dir = mkdtempSync(join(tmpdir(), 'oya-bundle-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('the prior feed and binary files survive a failed second download without staging residue', async (t) => {
  const dir = downloads(t);
  const old = sample('mac', '1.0.9');
  const next = sample('mac', '1.0.10');
  await installBundle(dir, 'mac', old.feed, old.request);
  const before = readdirSync(dir);
  for (const bad of [
    new Response('bad'),
    new Response('too long'),
    new Response(''),
    new Response(null, { status: 404 }),
  ]) {
    const fetch = (url) => (url.endsWith('dmg') ? bad : next.request(url));
    await assert.rejects(installBundle(dir, 'mac', next.feed, fetch));
    assert.deepEqual(readdirSync(dir), before);
    assert.equal(readFileSync(join(dir, 'latest-mac.yml'), 'utf8'), old.feed);
  }
});

test('matching or older versions cannot replace bytes, even when projected late', async (t) => {
  const dir = downloads(t);
  const win = sample('windows', '1.0.10');
  await installBundle(dir, 'windows', win.feed, win.request);
  const never = () => assert.fail('unnecessary download');
  await installBundle(dir, 'windows', win.feed, never);
  await installBundle(dir, 'windows', sample('windows', '1.0.9').feed, never);
  assert.equal(await installedVersion(dir, 'windows'), '1.0.10');
  assert.equal(await installedVersion(dir, 'mac'), null);
});

test('a malformed installed version fails closed before any network request', async (t) => {
  const dir = downloads(t);
  const { writeFileSync } = await import('node:fs');
  writeFileSync(join(dir, 'latest.yml'), 'malformed');
  await assert.rejects(
    installBundle(dir, 'windows', sample('windows', '1.2.3').feed, () => assert.fail()),
    /version/,
  );
});
