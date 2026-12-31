/** Verify that the release feed can name only the files that this desktop version produced. */
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { bundle, compareVersions, versionOfFeed } from '../../../../src/modules/downloads/bundles.ts';
import { sample } from './sample.ts';

test('accepts electron-builder feeds on both platforms, including Windows line endings', () => {
  const mac = sample('mac', '1.0.410');
  assert.deepEqual(
    bundle('mac', mac.feed).files.map((file) => file.name),
    Object.keys(mac.data),
  );
  const win = sample('windows', '1.0.427');
  assert.equal(bundle('windows', win.feed.replaceAll('\n', '\r\n')).version, '1.0.427');
});

test('version comparisons handle major, minor, decimal boundaries and equality', () => {
  assert.ok(compareVersions('1.1.0', '1.0.999') > 0);
  assert.ok(compareVersions('1.9.9', '2.0.1') < 0);
  assert.ok(compareVersions('1.0.10', '1.0.9') > 0);
  assert.equal(compareVersions('1.0.9', '1.0.9'), 0);
  for (const value of ['1.1.01', '1.2.3-rc1', '1.2.3/extra', '1.2.9007199254740992']) {
    assert.throws(() => versionOfFeed('version: ' + value + '\n'));
  }
});

test('reject mixed versions, external URLs, oversized files and altered legacy updater metadata', () => {
  const { feed } = sample('mac', '1.2.3');
  for (const invalid of [
    feed.replace('version: 1.2.3', 'version: 1.2.2'),
    feed.replace('url: ', 'url: https://example.com/'),
    feed.replace('size: 3', 'size: 0'),
    feed.replace('size: 3', 'size: 999999999'),
    feed.replace('path: Oya', 'path: Other'),
    feed.replace('files:', 'files: !tag'),
    feed + 'unexpected: true',
    feed.replace('universal.dmg', 'universal.zip'),
  ]) {
    assert.throws(() => bundle('mac', invalid));
  }
  assert.throws(() => bundle('windows', feed));
});
