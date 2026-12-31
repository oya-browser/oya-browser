/** Only a verified desktop workflow may advance the two production channels. */
import { bundle, compareVersions, versionOfFeed } from '../../server/src/modules/downloads/bundles.ts';
import { CHANNELS } from '../../server/src/modules/downloads/constants.ts';
import { CONFLICT, INVALID_PATCH, POLL_MS, REQUEST_MS, ROLLOUT_MS } from '../warm-pool/release/limits.mjs';
import { setTimeout as delay } from 'node:timers/promises';

/** The deployment mounts the whole directory so kubelet can replace each file atomically. */
const metadata = { namespace: 'oya-browser', name: 'oya-desktop-channels' };
/** Only this resource may change. A desktop publisher never patches a Deployment. */
const collection = '/api/v1/namespaces/' + metadata.namespace + '/configmaps';
const resource = collection + '/' + metadata.name;
/** Maximum conditional writes when both platforms are released at once. */
const MAX_ATTEMPTS = 3;
/** The live service also holds the fallback version on the first deployment. */
export const SITE = 'https://oyabrowser.com';

/** An anonymous request also checks the user-facing route through the edge cache. */
export async function liveFeed(platform, request = fetch) {
  const url = SITE + '/downloads/' + CHANNELS[platform].feed;
  const response = await request(url, { cache: 'no-store', signal: AbortSignal.timeout(REQUEST_MS) });
  if (!response.ok) throw Error('The live desktop feed is unavailable.');
  return response.text();
}

/** Test the UID and revision, including when adding the second platform for the first time. */
function save(api, current, key, feed) {
  if (!current)
    return api('POST', collection, { apiVersion: 'v1', kind: 'ConfigMap', metadata, data: { [key]: feed } });
  const { uid, resourceVersion } = current.metadata;
  if (!uid || !resourceVersion || !current.data) throw Error('Incomplete desktop publication metadata.');
  return api('PATCH', resource, [
    { op: 'test', path: '/metadata/uid', value: uid },
    { op: 'test', path: '/metadata/resourceVersion', value: resourceVersion },
    { op: 'add', path: '/data/' + key, value: feed },
  ]);
}

/** Never replace an already committed version or publish an older build after a newer one. */
function position(current, key, feed, live) {
  const committed = current?.data?.[key];
  const version = versionOfFeed(feed);
  const versions = [live, committed].filter(Boolean).map(versionOfFeed);
  if (versions.some((other) => compareVersions(version, other) < 0)) return 'superseded';
  if (committed === feed || live === feed) return 'published';
  if (versions.includes(version)) throw Error('Version already published with different content.');
  return 'new';
}

/** A successful upload cannot authorize a stale write. Recheck the version on every conflict. */
export async function advance(api, platform, feed, live) {
  const key = CHANNELS[platform].feed;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const current = await api('GET', resource, undefined, true);
    const state = position(current, key, feed, live);
    if (state !== 'new') return state;
    if (await commit(api, current, key, feed)) return 'published';
  }
  throw Error('Concurrent desktop publication. Retry this desktop job.');
}

/** Retry only a conflict or conditional patch failure, never a transport failure with unknown outcome. */
async function commit(api, current, key, feed) {
  try {
    await save(api, current, key, feed);
    return true;
  } catch (error) {
    if (![CONFLICT, INVALID_PATCH].includes(error.status)) throw error;
    return false;
  }
}

/** Check that the public installer link resolves to this exact version as well as the feed. */
async function visible(platform, feed, request) {
  const { files } = bundle(platform, feed);
  const expected = '/downloads/' + files.at(-1).name;
  const options = { method: 'HEAD', redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(REQUEST_MS) };
  const response = await request(SITE + '/download/' + platform, options);
  return response.headers.get('location') === expected && (await request(SITE + expected, options)).ok;
}

/** Wait for asynchronous projection and verified local installation before claiming success. */
export async function confirm(platform, feed, request = fetch) {
  const deadline = Date.now() + ROLLOUT_MS;
  do {
    const live = await liveFeed(platform, request);
    if (compareVersions(versionOfFeed(live), versionOfFeed(feed)) > 0) return 'superseded';
    if (live === feed && (await visible(platform, feed, request))) return 'published';
    await delay(POLL_MS);
  } while (Date.now() < deadline);
  throw Error('Desktop files have not reached the public endpoints. Check the projection and retry.');
}
