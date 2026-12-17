/** Run every server test on Macs too, where the patched Linux engine cannot launch directly. */
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/** Keep each run bound to its own image, even when another checkout builds at the same time. */
function runLinuxIntegration(run) {
  const platform = ['--platform', 'linux/amd64'];
  const build = ['build', ...platform, '--quiet', '--file', 'scripts/server-integration.Dockerfile', '.'];
  const image = run('docker', build, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();
  const flags = ['--rm', '--init', '--network=none', '--shm-size=768m'];
  run('docker', ['run', ...platform, ...flags, image], { stdio: 'inherit' });
}

/** Honor an explicit engine and preserve the ordinary npm command on every other platform. */
export function testServer({ platform, env }, run = execFileSync) {
  const npm = (...args) =>
    run(process.execPath, [env.npm_execpath, ...args, '--prefix', 'server'], { stdio: 'inherit' });
  if (platform !== 'darwin' || env.OYA_NATIVE_ENGINE) return npm('test');
  npm('run', 'test:unit');
  console.log('Running server integrations with the patched Linux Oya engine in Docker.');
  runLinuxIntegration(run);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) testServer(process);
