/** Only the production projection starts the poller. One platform cannot prevent the other from advancing. */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { followDesktopReleases, latestInstaller } from '../../../../src/modules/downloads/index.ts';
import { installBundle } from '../../../../src/modules/downloads/repository.ts';
import { sample } from './sample.ts';

/** Keep the mounted feeds and published bytes separate, just as kubelet does. */
function folders(t) {
  const downloads = mkdtempSync(join(tmpdir(), 'oya-desktop-'));
  t.after(() => rmSync(downloads, { recursive: true, force: true }));
  t.mock.timers.enable({ apis: ['setTimeout'] });
  return { downloads, channels: join(downloads, 'channels') };
}

test('a self-hosted server without the production mount performs no refresh', async (t) => {
  const source = folders(t);
  const request = t.mock.fn();
  await followDesktopReleases({ ...source, request })({ path: '/mac' }, {}, () => {});
  assert.equal(request.mock.callCount(), 0);
  assert.equal(await latestInstaller(source.downloads, 'windows'), null);
});

test('a corrupt Mac projection does not block a verified Windows channel', async (t) => {
  const source = folders(t);
  const win = sample('windows', '1.2.3');
  const warning = t.mock.method(console, 'warn', () => {});
  mkdirSync(source.channels);
  writeFileSync(join(source.channels, 'latest-mac.yml'), 'invalid');
  writeFileSync(join(source.channels, 'latest.yml'), win.feed);
  const ready = followDesktopReleases({ ...source, request: win.request });
  await Promise.all(['/mac', '/windows'].map((path) => ready({ path }, {}, () => {})));
  assert.equal(await latestInstaller(source.downloads, 'windows'), Object.keys(win.data)[0]);
  assert.equal(await latestInstaller(source.downloads, 'mac'), null);
  assert.equal(warning.mock.callCount(), 1);
});

test('on restart the active feed, link and versioned file wait for their channel without blocking other requests', async (t) => {
  const source = folders(t);
  const old = sample('windows', '1.2.2');
  const win = sample('windows', '1.2.3');
  await installBundle(source.downloads, 'windows', old.feed, old.request);
  mkdirSync(source.channels);
  writeFileSync(join(source.channels, 'latest.yml'), win.feed);
  const transfer = Promise.withResolvers();
  const ready = followDesktopReleases({ ...source, request: () => transfer.promise });
  const filename = Object.keys(win.data)[0];
  const next = t.mock.fn();
  const pending = ['/windows', '/latest.yml', '/' + filename].map((path) => ready({ path }, {}, next));
  await ready({ path: '/mac' }, {}, () => {});
  assert.equal(next.mock.callCount(), 0);
  transfer.resolve(win.request(filename));
  await Promise.all(pending);
  assert.equal(next.mock.callCount(), pending.length);
  assert.equal(await latestInstaller(source.downloads, 'windows'), filename);
});
