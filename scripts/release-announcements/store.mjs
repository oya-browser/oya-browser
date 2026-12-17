/** Keep the single-use refresh token in a dedicated Secret never mounted in the application. */
import { spawnSync } from 'node:child_process';
import { SECRET_NAME, STORAGE_MS } from './constants.mjs';

/** Pass the Secret by stdin. kubectl needs only its generated kubeconfig and executable search path. */
function invoke(run, namespace, args, input) {
  if (!namespace || (!process.env.KUBECONFIG && run === spawnSync)) throw Error('Cluster configuration missing');
  const { PATH, KUBECONFIG } = process.env;
  const result = run('kubectl', ['--namespace', namespace, ...args, '-o', 'json'], {
    env: { PATH, KUBECONFIG },
    input,
    encoding: 'utf8',
    timeout: STORAGE_MS,
    killSignal: 'SIGKILL',
  });
  if (result.status !== 0 || result.error) throw Error('Credential store unavailable');
  return result.stdout === '' ? undefined : JSON.parse(result.stdout);
}

/** A missing object can bootstrap the first run. Empty, corrupt or interrupted records must fail closed. */
function validate(row) {
  const { metadata, kind } = row ?? {};
  if (kind !== 'Secret' || metadata?.name !== SECRET_NAME || !metadata.resourceVersion)
    throw Error('Invalid credential record');
  return row;
}

/** Use resourceVersion for compare-and-swap. Only an absent record allows create. */
function save(call, version, data) {
  const metadata = { name: SECRET_NAME, resourceVersion: version };
  const input = JSON.stringify({ apiVersion: 'v1', kind: 'Secret', metadata, type: 'Opaque', stringData: data });
  const row = call([version ? 'replace' : 'create', '-f', '-'], input);
  return validate(row);
}

/** Confirm the server stored precisely the state that the next release must read. */
function contents(row, key) {
  const value = validate(row).data?.[key];
  if (!value) throw Error('Missing credential state');
  return Buffer.from(value, 'base64').toString('utf8');
}

/** Read the current grant without changing it until the bootstrap history check succeeds. */
function read(call, seed) {
  const row = call(['get', 'secret', SECRET_NAME, '--ignore-not-found']);
  if (row !== undefined && contents(row, 'state') !== 'ready') throw Error('Renewal incomplete');
  const refresh = row === undefined ? seed : contents(row, 'refresh');
  if (!refresh?.trim()) throw Error('Missing initial grant');
  return { refresh, initial: row === undefined, lock: () => lock(call, row?.metadata.resourceVersion) };
}

/** Compare-and-swap only after read-only preflight succeeds. */
function lock(call, version) {
  const locked = save(call, version, { state: 'rotating' });
  if (contents(locked, 'state') !== 'rotating') throw Error('Claim failed');
  return (next) => commit(call, locked.metadata.resourceVersion, next);
}

/** Refuse to post until the next release can renew access. */
function commit(call, version, refresh) {
  const saved = save(call, version, { state: 'ready', refresh });
  if (contents(saved, 'state') !== 'ready' || contents(saved, 'refresh') !== refresh)
    throw Error('Credential replacement unconfirmed');
}

/** Inject the command runner for hermetic tests of the actual storage protocol. */
export function tokenStore(namespace, run = spawnSync) {
  const call = (args, input) => invoke(run, namespace, args, input);
  return { read: (seed) => read(call, seed) };
}
