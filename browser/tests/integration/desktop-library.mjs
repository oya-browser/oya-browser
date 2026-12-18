/** Run the desktop library regression in Oya's branded stock runtime with a disposable profile. */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { developmentExecutable } from '../../src/dev/launch.ts';

const profile = await mkdtemp(join(tmpdir(), 'oya-desktop-library-'));
const fixture = fileURLToPath(new URL('./desktop-library-electron.cjs', import.meta.url));
const deadlineMs = 60_000;
const child = spawn(developmentExecutable(), [fixture], {
  stdio: 'inherit',
  timeout: deadlineMs,
  env: { ...process.env, OYA_DESKTOP_LIBRARY_PROFILE: profile },
});
child.on('error', (error) => {
  console.error(error);
  process.exitCode = 1;
});
child.on('close', async (code, signal) => {
  if (signal) console.error('Desktop regression terminated by', signal);
  // A normal app.quit() can exit successfully even when a test assertion failed.
  process.exitCode = code === 0 && existsSync(join(profile, 'passed')) ? 0 : 1;
  await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
