/** Bounded host commands, safe diagnostics and durable state, independent of the running server. */
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { join } from 'node:path';
import { DIRECTORY, OUTPUT_LIMIT, PRIVATE, PROBE_MS, STOP_MS } from './constants.mjs';

/** Only these operator messages can be printed. Subprocess errors can contain credentials. */
export class Blocked extends Error {}
/** Fail closed whenever a required precondition is uncertain. */
export function requireOK(ok, message) {
  if (!ok) throw new Blocked(message);
}
/** Keep filesystem and process exception details out of unattended logs. */
export function reason(error) {
  return error instanceof Blocked
    ? error.message
    : 'Could not access update files. Check ownership, permissions and free space.';
}

/** Kill the entire command group, including helpers that kept the output pipe open. */
function signal(child, name) {
  if (!child.pid) return;
  try {
    process.kill(-child.pid, name);
  } catch {
    /* Already exited. */
  }
}

/** Cancellation is not complete until the command has released its resources. */
function deadline(child, ms) {
  let stopping = false,
    kill;
  const stop = () => {
    if (stopping) return;
    stopping = true;
    signal(child, 'SIGTERM');
    kill = setTimeout(() => signal(child, 'SIGKILL'), STOP_MS);
  };
  const timer = setTimeout(stop, ms);
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
  return () => {
    clearTimeout(timer);
    clearTimeout(kill);
    process.off('SIGTERM', stop);
    process.off('SIGINT', stop);
    if (stopping) signal(child, 'SIGKILL');
    return stopping;
  };
}

/** Keep the deployment environment independent of a caller's shell or another Compose project. */
function environment() {
  const { HOME, PATH } = process.env;
  return {
    HOME,
    PATH,
    LC_ALL: 'C',
    GIT_TERMINAL_PROMPT: '0',
    GIT_NO_REPLACE_OBJECTS: '1',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: '/dev/null',
  };
}

/** Never pass an argument through a shell or inherit arbitrary credential and project overrides. */
export async function command(bin, args, error, options = {}) {
  const { cwd, timeout = PROBE_MS, input, quiet = false, emptyCron = false } = options;
  const child = spawn(bin, args, {
    cwd,
    env: environment(),
    detached: true,
    stdio: ['pipe', quiet ? 'ignore' : 'pipe', emptyCron ? 'pipe' : 'ignore'],
  });
  const finish = deadline(child, timeout);
  const output = [];
  let bytes = 0;
  const receive = (b) => {
    bytes += b.length;
    if (bytes <= OUTPUT_LIMIT) output.push(b);
    else signal(child, 'SIGKILL');
  };
  child.stdout?.on('data', receive);
  // Never copy a warning into a crontab, even if reading the table succeeded.
  const warnings = [];
  child.stderr?.on('data', (b) => {
    bytes += b.length;
    if (bytes <= OUTPUT_LIMIT) warnings.push(b);
    else signal(child, 'SIGKILL');
  });
  child.stdin.on('error', () => {});
  child.stdin.end(input);
  const code = await new Promise((resolve) => {
    child.once('error', () => resolve(null));
    child.once('close', resolve);
  });
  requireOK(!finish() && bytes <= OUTPUT_LIMIT, error);
  const text = Buffer.concat(output).toString();
  if (
    emptyCron &&
    code === 1 &&
    !text &&
    /^(?:crontab: )?no crontab for [^\n]+\n?$/.test(Buffer.concat(warnings).toString())
  )
    return '';
  requireOK(code === 0 && !warnings.length, error);
  return text;
}

const REGULAR_FILE = 'Expected a regular file. Check the deployment and update state paths.';

/** Reject links at open time and avoid waiting for a writer if the path is a pipe. */
function openFile(path) {
  const { O_RDONLY, O_NOFOLLOW, O_NONBLOCK } = fs.constants;
  requireOK(O_NOFOLLOW, REGULAR_FILE);
  try {
    return fs.openSync(path, O_RDONLY | O_NOFOLLOW | O_NONBLOCK);
  } catch (error) {
    requireOK(error.code !== 'ELOOP', REGULAR_FILE);
    throw error;
  }
}

/** A restore or edit while reading must not become the basis of the next settings or state write. */
function verifyEntry(path, before) {
  const now = fs.lstatSync(path, { bigint: true });
  requireOK(now.isFile() && before.dev === now.dev && before.ino === now.ino, REGULAR_FILE);
  requireOK(before.size === now.size && before.mtimeNs === now.mtimeNs, REGULAR_FILE);
}

/** Read the same regular file we validated and reject a stale snapshot. */
export function file(path) {
  const descriptor = openFile(path);
  try {
    const before = fs.fstatSync(descriptor, { bigint: true });
    requireOK(before.isFile(), REGULAR_FILE);
    const data = fs.readFileSync(descriptor, 'utf8');
    verifyEntry(path, before);
    return data;
  } finally {
    fs.closeSync(descriptor);
  }
}

/** Replace settings or state in one rename, never via a shared temporary directory. */
export function save(path, value) {
  const tmp = path + '.' + randomUUID();
  try {
    fs.writeFileSync(tmp, value, { flag: 'wx', mode: PRIVATE });
    fs.renameSync(tmp, path);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

/** A normal clone owns its scheduler state. Linked worktrees share too much state to update independently. */
export function storage() {
  requireOK(
    fs.existsSync('.git') && fs.lstatSync('.git').isDirectory(),
    'Run from an Oya checkout with its own .git directory.',
  );
  const path = join('.git', 'oya-auto');
  if (!fs.existsSync(path)) fs.mkdirSync(path, { mode: DIRECTORY });
  requireOK(fs.lstatSync(path).isDirectory(), 'Check the .git/oya-auto directory.');
  return path;
}

/** Also used by the existing manual updater and the single-host deployment script. */
export async function exclusive(task) {
  const lock = '.git/oya-update.lock';
  try {
    fs.mkdirSync(lock, { mode: DIRECTORY });
  } catch (e) {
    requireOK(e.code !== 'EEXIST', 'Update already running. Check the updater before retrying.');
    throw e;
  }
  try {
    return await task();
  } finally {
    fs.rmdirSync(lock);
  }
}
