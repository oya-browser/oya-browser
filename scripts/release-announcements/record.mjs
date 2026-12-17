/** A dedicated per-tag GitHub deployment records delivery independently of production health. */
import { createHmac } from 'node:crypto';
import { NETWORK_MS, SOCIAL_ENV } from './constants.mjs';

const ORIGIN = 'https://api.github.com/repos/oya-browser/oya-browser';

/** Reuse a short deadline and never forward credentials on redirects. */
function request(token, body) {
  const headers = {
    Authorization: 'Bearer ' + token,
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json',
  };
  const options = body ? { method: 'POST', body: JSON.stringify(body) } : {};
  return { ...options, headers, redirect: 'error', signal: AbortSignal.timeout(NETWORK_MS) };
}

/** Use only repository-scoped requests and never expose error bodies. */
function github(send, token) {
  return async (path, body) => {
    const r = await send(ORIGIN + path, request(token, body));
    if (!r.ok) throw Error('Release record unavailable');
    return r.json();
  };
}

/** An absent status means an interrupted run. A new post is unsafe until someone checks X. */
async function prior(api, task) {
  const rows = await api('/deployments?environment=' + SOCIAL_ENV + '&task=' + task + '&per_page=1');
  if (!Array.isArray(rows)) throw Error('Invalid delivery history');
  if (!rows.length) return 'new';
  const [row] = rows;
  if (row.task !== task || !Number.isSafeInteger(row.id)) throw Error('Invalid delivery record');
  const [status] = await api('/deployments/' + row.id + '/statuses?per_page=1');
  return status?.state ?? 'pending';
}

/** The record must never merge branches or deploy to the production environment. */
function reservation(task, sha) {
  return {
    ref: sha,
    task,
    environment: SOCIAL_ENV,
    auto_merge: false,
    required_contexts: [],
    production_environment: false,
  };
}

/** Persist the reservation before sending an announcement. The workflow serializes runs for the same release. */
async function reserve(api, task, sha) {
  const record = await api('/deployments', reservation(task, sha));
  if (!Number.isSafeInteger(record.id) || record.sha !== sha) throw Error('Invalid reservation');
  const path = '/deployments/' + record.id + '/statuses';
  const update = (state, url) => api(path, { state, auto_inactive: false, log_url: url });
  await update('pending');
  return update;
}

/** Compare against the current commit, peeling the annotated tag created by release.sh. */
async function matchesTag(api, tag, sha) {
  const { object } = await api('/git/ref/tags/' + tag);
  if (object.type === 'commit') return object.sha === sha;
  if (object.type !== 'tag' || !/^[a-f0-9]{40}$/.test(object.sha)) return false;
  const annotated = await api('/git/tags/' + object.sha);
  return annotated.object.type === 'commit' && annotated.object.sha === sha;
}

/**
 * Mark a bootstrap grant as consumed outside the cluster so losing its Secret cannot replay it.
 * Only an opaque, domain-specific identifier is visible in deployment history.
 */
async function bootstrap(api, env) {
  const id = createHmac('sha256', env.X_REFRESH_TOKEN).update('oya-release-x-once').digest('hex');
  const task = 'initialize-x-' + id;
  if ((await prior(api, task)) !== 'new') throw Error('Initial grant already claimed');
  return async () => {
    const confirm = await reserve(api, task, env.GITHUB_SHA);
    await confirm('success');
  };
}

/** A removed, draft or pre-release must never be announced by a workflow re-run. */
export async function prepare(send, env, tag, target) {
  const api = github(send, env.GITHUB_TOKEN);
  const release = await api('/releases/tags/' + tag);
  if (release.tag_name !== tag || release.draft !== false || release.prerelease !== false || !release.published_at)
    return { state: 'unpublished' };
  if (!(await matchesTag(api, tag, env.GITHUB_SHA))) return { state: 'moved' };
  const task = 'announce-' + target + '-' + tag;
  const state = await prior(api, task);
  if (state !== 'new' && state !== 'failure') return { state };
  return { reserve: () => reserve(api, task, env.GITHUB_SHA), bootstrap: () => bootstrap(api, env) };
}
