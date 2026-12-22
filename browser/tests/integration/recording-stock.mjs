/**
 * Run the recording regression on stock Electron, the engine the desktop app ships. Never
 * OYA_NATIVE_ENGINE: the patched engine has its own suite (recording.mjs), and for two months
 * nothing recorded on the engine people use.
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
const executable = createRequire(import.meta.url)('electron');
const child = spawn(executable, ['tests/integration/recording-stock-electron.cjs'], { stdio: 'inherit' });
child.on('error', (error) => {
  console.error(error);
  process.exitCode = 1;
});
child.on('exit', (code) => {
  process.exitCode = code ?? 1;
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
