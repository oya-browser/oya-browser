/** Exercise the real Settings row, an explicit launch restriction and a disposable HTTPS origin. */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { developmentExecutable } from '../../src/dev/launch.ts';

if (process.platform !== 'darwin') throw Error('Global Privacy Control is currently available only on macOS');
const fixture = (name) => fileURLToPath(new URL('./global-privacy-' + name, import.meta.url));
const profile = mkdtempSync(join(tmpdir(), 'oya-privacy-'));
const subject = ['-subj', '/CN=127.0.0.1', '-days', '1'];
try {
  execFileSync(
    'openssl',
    ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'test.key', '-out', 'test.crt', ...subject],
    { cwd: profile, stdio: 'ignore' },
  );
  await build({
    entryPoints: [fixture('renderer.tsx')],
    bundle: true,
    outfile: join(profile, 'settings.js'),
    jsx: 'automatic',
    loader: { '.woff2': 'file' },
    define: { 'process.env.NODE_ENV': '"production"' },
  });
  writeFileSync(
    join(profile, 'index.html'),
    '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="settings.css"><body><div id="root"></div><script src="settings.js"></script>',
  );
  const executable = developmentExecutable();
  for (const stage of ['default', 'restricted', 'enabled', 'reverted']) {
    const env = {
      PATH: process.env.PATH,
      TMPDIR: process.env.TMPDIR,
      HOME: profile,
      OYA_PRIVACY_PROFILE: profile,
      OYA_PRIVACY_STAGE: stage,
    };
    const args = [fixture('electron.cjs')];
    if (stage === 'restricted') args.push('--disable-features=GlobalPrivacyControlForce');
    execFileSync(executable, args, { env, stdio: 'inherit', timeout: 30000 });
  }
} finally {
  rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}
