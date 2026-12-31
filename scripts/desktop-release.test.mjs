/** Exercise signed release publication, projection races and recovery without GitHub or cluster access. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { sample } from '../server/tests/unit/modules/downloads/sample.ts';
import { advance, confirm } from '../k8s/desktop/channels.mjs';
import { publishFiles, signedBundle } from '../k8s/desktop/publish.mjs';
import { carryLive } from '../k8s/desktop/carry.mjs';

/** A local signed artifact, with no real binaries or secrets. */
function workingDir(t) {
  const dir = mkdtempSync(join(tmpdir(), 'oya-desktop-workflow-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/** Lay out the same files that the signed build artifact contains. */
function stage(dir, platform = 'mac', version = '1.0.10') {
  const { feed, data } = sample(platform, version);
  const name = platform === 'mac' ? 'latest-mac.yml' : 'latest.yml';
  const files = { ...data, [name]: feed };
  for (const [key, body] of Object.entries(files)) writeFileSync(join(dir, key), body);
  return files;
}

test('the live website selects a version but only official release assets enter the image', async (t) => {
  const dir = workingDir(t);
  const win = sample('windows', '1.2.3');
  const installer = Object.keys(win.data)[0];
  const base = 'https://github.com/oya-browser/oya-browser/releases/download/v1.2.3/';
  const calls = [];
  await carryLive(dir, 'windows', async (url) => {
    calls.push(url);
    return new Response(url.endsWith('latest.yml') ? win.feed : win.data[installer]);
  });
  assert.deepEqual(calls, ['https://oyabrowser.com/downloads/latest.yml', base + 'latest.yml', base + installer]);
  assert.equal(readFileSync(join(dir, installer), 'utf8'), win.data[installer]);
});

test('a substituted feed or missing release cannot commit a website-supplied bundle', async (t) => {
  const dir = workingDir(t);
  const win = sample('windows', '1.2.3');
  for (const official of [new Response(win.feed.replace('2026-12', '2026-11')), new Response(null, { status: 404 })]) {
    const request = t.mock.fn(async (url) =>
      url.startsWith('https://oyabrowser.com/') ? new Response(win.feed) : official,
    );
    await assert.rejects(carryLive(dir, 'windows', request), /official release/);
    assert.equal(request.mock.callCount(), 2);
    assert.throws(() => readFileSync(join(dir, 'latest.yml')), { code: 'ENOENT' });
  }
});

test('binary hashes must match on anonymous download before uploading the updater feed', async (t) => {
  const dir = workingDir(t);
  const files = stage(dir);
  const uploaded = [];
  const get = async (url) => new Response(files[url.split('/').pop()]);
  const put = (_dir, _tag, names) => uploaded.push(names);
  const feed = await publishFiles(dir, 'mac', 'v1.0.10', get, put);
  assert.equal(feed, files['latest-mac.yml']);
  assert.deepEqual(uploaded, [Object.keys(files).slice(0, 2), ['latest-mac.yml']]);
});

test('do not publish a manifest when the public release has partial or different assets', async (t) => {
  const dir = workingDir(t);
  stage(dir);
  for (const bad of [new Response('bad'), new Response(null, { status: 404 })]) {
    const uploaded = [];
    await assert.rejects(
      publishFiles(
        dir,
        'mac',
        'v1.0.10',
        async () => bad,
        (_dir, _tag, names) => uploaded.push(...names),
      ),
    );
    assert.ok(!uploaded.includes('latest-mac.yml'));
  }
  await assert.rejects(signedBundle(dir, 'mac', 'v1.0.11'), /tag/);
  await assert.rejects(signedBundle(dir, 'windows', 'v1.0.10'), /ENOENT/);
});

test('a modified public feed fails publication even if the installer matches', async (t) => {
  const dir = workingDir(t);
  stage(dir, 'windows');
  const request = async (url) => new Response(url.endsWith('.exe') ? 'exe' : 'wrong feed');
  await assert.rejects(
    publishFiles(dir, 'windows', 'v1.0.10', request, () => {}),
    /feed mismatch/,
  );
});

const prior = sample('mac', '1.0.9').feed;
const next = sample('mac', '1.0.10').feed;
const later = sample('mac', '1.0.11').feed;
const metadata = { uid: 'original', resourceVersion: '42' };

test('first publication creates only one channel and can be repeated without writes', async () => {
  let current;
  const api = async (method, path, body) => {
    if (method === 'GET') return current;
    assert.equal(method, 'POST');
    assert.equal(path, '/api/v1/namespaces/oya-browser/configmaps');
    assert.equal(current, undefined);
    current = body;
  };
  assert.equal(await advance(api, 'mac', next, prior), 'published');
  assert.deepEqual(current.data, { 'latest-mac.yml': next });
  assert.equal(await advance(api, 'mac', next, prior), 'published');
});

test('the other channel survives a conflict and a late older desktop cannot regress either channel', async () => {
  let writes = 0;
  let current = { metadata, data: { 'latest.yml': sample('windows', '1.0.8').feed } };
  const api = async (method, _path, body) => {
    if (method === 'GET') return current;
    assert.equal(method, 'PATCH');
    assert.deepEqual(body, [
      { op: 'test', path: '/metadata/uid', value: 'original' },
      { op: 'test', path: '/metadata/resourceVersion', value: '42' },
      { op: 'add', path: '/data/latest-mac.yml', value: next },
    ]);
    writes++;
    current = { metadata, data: { ...current.data, 'latest-mac.yml': later } };
    throw Object.assign(Error(), { status: 422 });
  };
  assert.equal(await advance(api, 'mac', next, prior), 'superseded');
  assert.equal(writes, 1);
  assert.equal(await advance(async () => null, 'mac', next, later), 'superseded');
});

test('reject changed bytes under the same version and stop retrying ambiguous errors', async () => {
  const current = { metadata, data: { 'latest-mac.yml': next } };
  await assert.rejects(
    advance(async () => current, 'mac', next.replace('2026-12', '2026-11'), prior),
    /already published/,
  );
  let calls = 0;
  await assert.rejects(
    advance(
      async (method) => {
        if (method === 'GET') return null;
        calls++;
        throw Error('response lost');
      },
      'mac',
      next,
      prior,
    ),
    /response lost/,
  );
  assert.equal(calls, 1);
});

test('confirmation checks the live manifest, stable link and downloadable bytes', async () => {
  const location = '/downloads/Oya.Browser-1.0.10-universal.dmg';
  const responses = [
    new Response(next),
    new Response(null, { status: 302, headers: { location } }),
    new Response(null),
  ];
  const calls = [];
  const request = async (url, options) => {
    calls.push([new URL(url).pathname, options.method]);
    return responses.shift();
  };
  assert.equal(await confirm('mac', next, request), 'published');
  assert.deepEqual(calls, [
    ['/downloads/latest-mac.yml', undefined],
    ['/download/mac', 'HEAD'],
    [location, 'HEAD'],
  ]);
  assert.equal(await confirm('mac', next, async () => new Response(later)), 'superseded');
});

test('the Linux server image can retain different complete platform versions from the previous image offline', (t) => {
  const dir = workingDir(t);
  const target = join(dir, 'server/downloads');
  mkdirSync(target, { recursive: true });
  const files = { ...stage(dir), ...stage(dir, 'windows', '1.0.9') };
  execFileSync(process.execPath, [resolve('k8s/desktop/carry.mjs'), dir], { cwd: dir, stdio: 'pipe' });
  for (const [name, data] of Object.entries(files)) assert.equal(readFileSync(join(target, name), 'utf8'), data);
});
