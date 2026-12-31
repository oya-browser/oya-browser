/**
 * k8s/scripts/desktop-changed.sh decides whether a release builds the desktop apps. It compares
 * against the version the live update feed serves, so a release CI stopped before it built the
 * apps (1.0.341) never makes the next one skip its desktop changes.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

/** The script under test, run from inside each scratch repository. */
const SCRIPT = resolve('k8s/scripts/desktop-changed.sh');

/** Runs git in `dir` quietly, as a fixed scratch identity. */
const git = (dir, ...args) =>
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: dir, stdio: 'pipe' });

/** A repository with v1 (shipped), v2 (desktop change, never shipped) and v3 (server only). */
function history(t) {
  const dir = mkdtempSync(join(tmpdir(), 'oya-desktop-changed-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, 'browser'));
  mkdirSync(join(dir, 'server'));
  git(dir, 'init', '-q');
  const commit = (file, text, tag) => {
    writeFileSync(join(dir, file), text);
    git(dir, 'add', '-A');
    git(dir, 'commit', '-qm', tag);
    git(dir, 'tag', '-a', tag, '-m', tag);
  };
  commit('browser/app.js', 'one', 'v1.0.1');
  commit('browser/app.js', 'two', 'v1.0.2');
  commit('server/index.js', 'three', 'v1.0.3');
  return dir;
}

/** The script's answer for `tag` when the feed serves `served` (null: the feed cannot be read). */
function answer(dir, tag, served, windows = served) {
  const feed = join(dir, 'latest-mac.yml');
  if (served) writeFileSync(feed, `version: ${served}\nfiles: []\n`);
  const win = join(dir, 'latest.yml');
  if (windows) writeFileSync(win, `version: ${windows}\nfiles: []\n`);
  const env = {
    ...process.env,
    WINDOWS_FEED: `file://${win}`,
    DESKTOP_FEED: served ? `file://${feed}` : 'file:///nonexistent/feed.yml',
  };
  return execFileSync('bash', [SCRIPT, tag], { cwd: dir, env }).toString().trim().split('\n');
}

test('builds the desktop when a release since the live one changed it, even if that release never shipped', (t) => {
  assert.equal(answer(history(t), 'v1.0.3', '1.0.1').at(-1), 'changed=true');
});

test('skips the desktop when nothing in it changed since the live release', (t) => {
  assert.equal(answer(history(t), 'v1.0.3', '1.0.2').at(-1), 'changed=false');
});

test('builds the desktop when the live version cannot be read or has no tag', (t) => {
  const dir = history(t);
  assert.equal(answer(dir, 'v1.0.3', null).at(-1), 'changed=true');
  assert.equal(answer(dir, 'v1.0.3', '0.0.9').at(-1), 'changed=true');
});

test('only the platform still behind needs signing when a release partially succeeded', (t) => {
  const dir = history(t);
  assert.deepEqual(answer(dir, 'v1.0.3', '1.0.2', '1.0.1'), ['mac=false', 'windows=true', 'changed=true']);
  assert.deepEqual(answer(dir, 'v1.0.3', '1.0.1', '1.0.2'), ['mac=true', 'windows=false', 'changed=true']);
});

test('never rebuild a tag that is already installed or superseded', (t) => {
  assert.deepEqual(answer(history(t), 'v1.0.3', '1.0.10', '1.0.3'), ['mac=false', 'windows=false', 'changed=false']);
});

test('a Windows CRLF feed for the deployed tag never starts a second signing job', (t) => {
  assert.deepEqual(answer(history(t), 'v1.0.3', '1.0.3', '1.0.3\r'), ['mac=false', 'windows=false', 'changed=false']);
});
