/**
 * Run the recording regression on stock Electron, the engine the desktop app ships. Never
 * OYA_NATIVE_ENGINE: the patched engine has its own suite (recording.mjs), and for two months
 * nothing recorded on the engine people use.
 */
import { execFileSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
// The package ships macOS's path.txt, so elsewhere its first require answers a path that is not there. Installing first corrects it.
execFileSync(process.execPath, [require.resolve('electron/install.js')], { stdio: 'inherit' });
const executable = require('electron');
// A CI runner refuses Electron's sandbox until root sets up its helper; the pages here are the test's own.
const ciArgs = process.platform === 'linux' && process.env.CI === 'true' ? ['--no-sandbox'] : [];
const child = spawn(executable, [...ciArgs, 'tests/integration/recording-stock-electron.cjs'], { stdio: 'inherit' });
child.on('error', (error) => {
  console.error(error);
  process.exitCode = 1;
});
child.on('exit', (code) => {
  process.exitCode = code ?? 1;
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
