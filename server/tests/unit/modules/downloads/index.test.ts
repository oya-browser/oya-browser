/**
 * Unit tests for the stable download addresses: each platform redirects to its
 * newest installer, compared by version number rather than by name; a folder
 * with none, a missing folder and an unknown platform answer 404; the redirect
 * stays under /downloads so the file is still counted.
 */
import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express from 'express';
import { downloadFiles, downloadRoutes, latestInstaller } from '../../../../src/modules/downloads/index.ts';
import { sample } from './sample.ts';
import { installBundle } from '../../../../src/modules/downloads/repository.ts';
import { Status } from '../../../../src/platform/http-status.ts';

const dirs: string[] = [];
const linux = 'Oya.Browser-1.0.145-x64.AppImage';

/** A scratch downloads folder holding empty files with these names. */
function folder(...names: string[]) {
  const dir = mkdtempSync(join(tmpdir(), 'oya-downloads-'));
  dirs.push(dir);
  for (const name of names) writeFileSync(join(dir, name), '');
  return dir;
}

/** Exercise the public addresses without following redirects to the real website. */
async function request(dir: string, path: string, method = 'GET', headers = {}) {
  const app = express().use('/download', downloadRoutes(dir)).use('/downloads', downloadFiles(dir));
  // On 127.0.0.1 itself: another program there could hold the same port as a wildcard listener, and answer instead.
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const port = (server.address() as any).port;
    const res = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers, redirect: 'manual' });
    return {
      status: res.status,
      location: res.headers.get('location'),
      type: res.headers.get('content-type'),
      body: await res.text(),
    };
  } finally {
    server.close();
  }
}

/** Platform clients follow only the response status and installer address. */
async function get(dir: string, platform: string) {
  const { status, location } = await request(dir, `/download/${platform}`);
  return { status, location };
}

describe('stable download addresses', () => {
  afterEach(() => dirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })));

  it('sends both bare download paths and link checks to the platform chooser', async () => {
    const dir = folder();
    for (const path of ['/download', '/download/', '/download?ref=blog']) {
      for (const method of ['GET', 'HEAD']) {
        const res = await request(dir, path, method);
        assert.equal(res.status, Status.PERMANENT_REDIRECT);
        assert.equal(res.location, '/#download');
      }
    }
  });

  it('marks a retired Linux installer gone without sending HTML or another installer', async () => {
    const dir = folder();
    const res = await request(dir, `/downloads/${linux}`);
    assert.equal(res.status, Status.GONE);
    assert.equal(res.location, null);
    assert.match(res.type ?? '', /^text\/plain/);
    assert.ok(res.body.includes('https://oyabrowser.com/#download'));
    assert.equal((await request(dir, `/downloads/${linux}`, 'HEAD')).status, Status.GONE);
  });

  it('serves retained files and updater feeds before applying the retirement rule', async () => {
    const dir = folder(linux, 'latest.yml', 'latest-mac.yml');
    for (const file of [linux, 'latest.yml', 'latest-mac.yml']) {
      writeFileSync(join(dir, file), 'original bytes');
      const res = await request(dir, `/downloads/${file}`);
      assert.equal(res.status, Status.OK);
      assert.equal(res.body, 'original bytes');
    }
  });

  it('leaves unrelated missing files to the normal 404 handler', async () => {
    const dir = folder();
    for (const file of ['other.AppImage', 'Oya.Browser-1.0.145-x64.exe', 'latest.yml', `archive/${linux}`])
      assert.equal((await request(dir, `/downloads/${file}`)).status, Status.NOT_FOUND);
  });

  it('redirects each platform to its newest installer under /downloads', async () => {
    const dir = folder(
      'Oya.Browser-1.0.222-universal.dmg',
      'Oya.Browser-1.0.223-universal.dmg',
      'Oya.Browser-1.0.223-x64.exe',
    );
    assert.deepEqual(await get(dir, 'mac'), { status: 302, location: '/downloads/Oya.Browser-1.0.223-universal.dmg' });
    assert.deepEqual(await get(dir, 'windows'), { status: 302, location: '/downloads/Oya.Browser-1.0.223-x64.exe' });
  });

  it('switches the feed with the installer and retains range support for an in-flight older update', async () => {
    const dir = folder();
    const old = sample('mac', '1.0.9');
    const next = sample('mac', '1.0.10');
    await installBundle(dir, 'mac', old.feed, old.request);
    const filename = '/downloads/Oya.Browser-1.0.9-universal.dmg';
    writeFileSync(join(dir, 'Oya.Browser-1.0.10-universal.dmg'), 'staged');
    assert.equal((await get(dir, 'mac')).location, filename);
    await installBundle(dir, 'mac', next.feed, next.request);
    assert.equal((await get(dir, 'mac')).location, '/downloads/Oya.Browser-1.0.10-universal.dmg');
    assert.equal((await request(dir, '/downloads/latest-mac.yml')).body, next.feed);
    const range = await request(dir, filename, 'GET', { range: 'bytes=1-2' });
    assert.equal(range.status, Status.PARTIAL_CONTENT);
    assert.equal(range.body, 'mg');
  });

  it('compares versions as numbers, not as text', async () => {
    const dir = folder(
      'Oya.Browser-1.0.9-universal.dmg',
      'Oya.Browser-1.0.223-universal.dmg',
      'Oya.Browser-1.0.30-universal.dmg',
    );
    assert.equal(await latestInstaller(dir, 'mac'), 'Oya.Browser-1.0.223-universal.dmg');
  });

  it('ignores update archives, feeds and other platforms', async () => {
    const dir = folder('Oya.Browser-1.0.300-universal.zip', 'latest-mac.yml', 'Oya.Browser-1.0.1-universal.dmg');
    assert.equal(await latestInstaller(dir, 'mac'), 'Oya.Browser-1.0.1-universal.dmg');
    assert.equal(await latestInstaller(dir, 'windows'), null);
  });

  it('answers 404 when there is no installer, no folder, or no such platform', async () => {
    assert.equal((await get(folder(), 'mac')).status, 404);
    assert.equal((await get(join(tmpdir(), 'oya-no-such-folder'), 'windows')).status, 404);
    assert.equal((await get(folder('Oya.Browser-1.0.1-universal.dmg'), 'linux')).status, 404);
  });
});
