/** Exercise the server test entry point without starting Docker or connecting to a real browser. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { testServer } from './test-server.mjs';

/** Record each command, returning the image ID just as a quiet Docker build does. */
function commands(platform, engine) {
  const calls = [];
  const env = { npm_execpath: 'npm-cli.js', OYA_NATIVE_ENGINE: engine };
  testServer({ platform, env }, (file, args) => {
    calls.push([file, ...args]);
    return 'sha256:fixture\n';
  });
  return calls;
}

test('an explicit Oya engine on macOS keeps the complete host suite', () => {
  assert.deepEqual(commands('darwin', '/engine'), [[process.execPath, 'npm-cli.js', 'test', '--prefix', 'server']]);
});

test('Linux keeps its existing engine requirement', () => {
  assert.deepEqual(commands('linux'), [[process.execPath, 'npm-cli.js', 'test', '--prefix', 'server']]);
});

test('a Mac without an engine runs host units and the checkout’s Linux integration image offline', () => {
  const [unit, build, run] = commands('darwin');
  assert.deepEqual(unit, [process.execPath, 'npm-cli.js', 'run', 'test:unit', '--prefix', 'server']);
  assert.deepEqual(build.slice(0, 4), ['docker', 'build', '--platform', 'linux/amd64']);
  assert.ok(build.includes('scripts/server-integration.Dockerfile'));
  assert.deepEqual(run.slice(0, 4), ['docker', 'run', '--platform', 'linux/amd64']);
  assert.ok(run.includes('--network=none') && run.includes('--rm'));
  assert.equal(run.at(-1), 'sha256:fixture');
});

test('any failing stage stops the test command and reports the failure', () => {
  for (const failure of ['test:unit', 'build', 'run-image']) {
    const run = (file, args) => {
      const stage = file === process.execPath ? 'test:unit' : args[0] === 'build' ? 'build' : 'run-image';
      if (stage === failure) throw new Error('stage failed');
      return 'sha256:fixture';
    };
    assert.throws(() => testServer({ platform: 'darwin', env: {} }, run), /stage failed/);
  }
});
