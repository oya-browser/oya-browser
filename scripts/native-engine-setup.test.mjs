/** Engine provisioning must reject missing pins and failed verification before publishing an executable. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

/** GitHub supplies neither repository variable on a pull request from a fork. */
const fork = { OYA_FORK_PR: 'true', OYA_ENGINE_URL: '', OYA_ENGINE_SHA256: '' };

/** Fake only external installation tools, so no test downloads or executes a browser. */
function fixture(t, overrides = {}) {
  const root = mkdtempSync(join(tmpdir(), 'oya-engine-setup-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const bin = join(root, 'bin');
  mkdirSync(bin);
  const output = join(root, 'env');
  const trace = join(root, 'trace');
  const policy = join(root, 'policy');
  const pins = join(root, 'pins');
  writeFileSync(output, '');
  writeFileSync(trace, '');
  writeFileSync(policy, '');
  writeFileSync(pins, '');
  for (const [name, body] of Object.entries({
    curl: 'printf "%s\\n" "$@" > "$PINS"',
    sha256sum: 'cat >> "$PINS"; exit "${CHECKSUM_STATUS:-0}"',
    tar: 'for arg in "$@"; do if [[ "$arg" == */distribution ]]; then touch "$arg/electron"; chmod +x "$arg/electron"; fi; done',
    sysctl: 'echo "${APPARMOR_RESTRICTED:-0}"',
    sudo: 'test "$1" = apparmor_parser && test "$2" = --replace || exit 2; cat "$3" > "$POLICY"; exit "${APPARMOR_STATUS:-0}"',
    'xvfb-run': 'exit "${PROBE_STATUS:-0}"',
  })) {
    writeFileSync(join(bin, name), '#!/bin/bash\necho ' + name + ' >> "$TRACE"\n' + body + '\n', { mode: 0o755 });
  }
  const result = spawnSync('bash', ['.github/actions/setup-native-engine/install.sh'], {
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: bin + ':' + process.env.PATH,
      RUNNER_OS: 'Linux',
      RUNNER_ARCH: 'X64',
      RUNNER_TEMP: root,
      GITHUB_ENV: output,
      TRACE: trace,
      POLICY: policy,
      PINS: pins,
      OYA_FORK_PR: 'false',
      OYA_ENGINE_URL: 'https://example.invalid/oya.tar.gz',
      OYA_ENGINE_SHA256: 'a'.repeat(64),
      ...overrides,
    },
  });
  return {
    ...result,
    exported: readFileSync(output, 'utf8'),
    calls: readFileSync(trace, 'utf8'),
    policy: readFileSync(policy, 'utf8'),
    pins: readFileSync(pins, 'utf8').split('\n'),
  };
}

test('a fork missing both variables verifies the documented public Oya release before export', (t) => {
  const result = fixture(t, fork);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const notes = readFileSync('browser/engine/README.md', 'utf8');
  const url = result.pins.find((line) =>
    line.startsWith('https://github.com/oya-browser/oya-browser/releases/download/'),
  );
  const checksum = result.pins.find((line) => /^[a-f0-9]{64}  .+\/runtime\.tar\.gz$/.test(line));
  assert.ok(url && notes.includes(url));
  assert.ok(checksum && notes.includes(checksum.split(' ')[0]));
  assert.equal(result.calls, 'curl\nsha256sum\ntar\nsysctl\nxvfb-run\n');
  assert.match(result.exported, /^OYA_NATIVE_ENGINE=.+\/distribution\/electron\n$/);
});

test('a fork with both settings uses the configured pair', (t) => {
  const result = fixture(t, { OYA_FORK_PR: 'true' });
  assert.equal(result.status, 0, result.stderr);
  assert.ok(result.pins.includes('https://example.invalid/oya.tar.gz'));
  assert.ok(result.pins.some((line) => line.startsWith(`${'a'.repeat(64)}  `)));
});

test('a fork cannot mix a partial override with the public release', (t) => {
  for (const field of ['OYA_ENGINE_URL', 'OYA_ENGINE_SHA256']) {
    const result = fixture(t, { OYA_FORK_PR: 'true', [field]: '' });
    assert.notEqual(result.status, 0);
    assert.equal(result.calls, '');
    assert.equal(result.exported, '');
  }
});

test('missing pins, insecure URLs and wrong platforms fail before downloading', (t) => {
  for (const overrides of [
    { OYA_ENGINE_URL: '', OYA_ENGINE_SHA256: '' },
    { OYA_ENGINE_URL: '' },
    { OYA_ENGINE_URL: 'http://example.invalid/engine' },
    { OYA_ENGINE_SHA256: '' },
    { OYA_ENGINE_SHA256: 'not-a-digest' },
    { RUNNER_OS: 'macOS' },
    { RUNNER_ARCH: 'ARM64' },
  ]) {
    const result = fixture(t, overrides);
    assert.notEqual(result.status, 0);
    assert.equal(result.calls, '');
    assert.equal(result.exported, '');
  }
});

test('a checksum mismatch prevents extraction and native execution for either pin source', (t) => {
  for (const source of [{}, fork]) {
    const result = fixture(t, { ...source, CHECKSUM_STATUS: '1' });
    assert.notEqual(result.status, 0);
    assert.equal(result.calls, 'curl\nsha256sum\n');
    assert.equal(result.exported, '');
  }
});

test('a failed native capability probe never publishes an executable', (t) => {
  const result = fixture(t, { PROBE_STATUS: '1' });
  assert.notEqual(result.status, 0);
  assert.equal(result.calls, 'curl\nsha256sum\ntar\nsysctl\nxvfb-run\n');
  assert.equal(result.exported, '');
});

test('restricted Ubuntu permits namespaces only for the verified engine before probing it', (t) => {
  const result = fixture(t, { APPARMOR_RESTRICTED: '1' });
  assert.equal(result.status, 0, result.stderr);
  const binary = result.exported.trim().slice('OYA_NATIVE_ENGINE='.length);
  assert.ok(result.policy.includes(`"${binary}" flags=(unconfined)`));
  assert.match(result.policy, /\n  userns,\n/);
  assert.equal(result.calls, 'curl\nsha256sum\ntar\nsysctl\nsudo\nxvfb-run\n');
});

test('a failed namespace policy installation prevents probing or publishing the engine', (t) => {
  const result = fixture(t, { APPARMOR_RESTRICTED: '1', APPARMOR_STATUS: '1' });
  assert.notEqual(result.status, 0);
  assert.equal(result.exported, '');
  assert.equal(result.calls, 'curl\nsha256sum\ntar\nsysctl\nsudo\n');
});

test('only successful checksum and capability verification publishes the engine', (t) => {
  const result = fixture(t);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.exported, /^OYA_NATIVE_ENGINE=.+\/distribution\/electron\n$/);
});
