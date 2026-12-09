/**
 * Refuse a Signal dependency that writes to the console. Older libsignal builds logged whole
 * WhatsApp session objects (keys included) from their session code, so this script used to
 * patch those files; libsignal 7 ships without a console call. It now only checks that none
 * came back, at install and again when the adapter starts, since a package can change between.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

/** Any console call; a dependency that has one can leak whatever it is handed into the server's logs. */
const CONSOLE_CALL = /\bconsole\s*\.\s*\w+\s*\(/;

/** The installed libsignal's folder, resolved the way baileys itself resolves it. */
function signalRoot() {
  const fromBaileys = createRequire(createRequire(import.meta.url).resolve('baileys'));
  return path.dirname(fromBaileys.resolve('libsignal/package.json'));
}

/** The .js files under `dir` (its own node_modules excluded) that contain a console call. */
export function consoleCallsIn(dir) {
  return fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && f.name.endsWith('.js') && !path.relative(dir, f.parentPath).includes('node_modules'))
    .map((f) => path.join(f.parentPath, f.name))
    .filter((file) => CONSOLE_CALL.test(fs.readFileSync(file, 'utf8')));
}

/** Throws when the installed libsignal could log; the server must not run WhatsApp on it unreviewed. */
export default function verify(root = signalRoot()) {
  const found = consoleCallsIn(root);
  if (found.length)
    throw new Error(`Signal dependency logs to the console; review it before upgrading: ${found.join(', ')}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) verify();
