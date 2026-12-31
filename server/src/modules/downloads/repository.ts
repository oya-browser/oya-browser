/** Keep complete installers locally for range requests, telemetry and independence from GitHub outages. */
import { createWriteStream } from 'node:fs';
import { mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { bundle, checked, compareVersions, type Asset, type Platform, versionOfFeed } from './bundles.ts';
import { CHANNELS, RELEASES, TRANSFER_MS } from './constants.ts';

/** Only immutable, version-qualified filenames from the approved release repository are fetched. */
async function retrieve(dir: string, version: string, file: Asset, request: typeof fetch) {
  const url = RELEASES + 'v' + version + '/' + file.name;
  const response = await request(url, { signal: AbortSignal.timeout(TRANSFER_MS) });
  if (!response.ok || !response.body) throw Error('Desktop asset unavailable.');
  await pipeline(checked(response.body, file), createWriteStream(join(dir, file.name), { flags: 'wx' }));
}

/** A missing feed is expected on an empty build workspace. Other I/O errors must not permit regression. */
export async function installedVersion(dir: string, platform: Platform) {
  try {
    return versionOfFeed(await readFile(join(dir, CHANNELS[platform].feed), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

/** Move complete, hash-checked files first. Renaming the feed last commits the installer and updater together. */
async function commit(dir: string, stage: string, name: string, next: ReturnType<typeof bundle>) {
  await writeFile(join(stage, name), next.feed);
  for (const file of next.files) await rename(join(stage, file.name), join(dir, file.name));
  await rename(join(stage, name), join(dir, name));
}

/** A hidden staging directory keeps interrupted transfers out of the public static file handler. */
export async function installBundle(dir: string, platform: Platform, feed: string, request = fetch) {
  const next = bundle(platform, feed);
  const current = await installedVersion(dir, platform);
  if (current && compareVersions(current, next.version) >= 0) return;
  await stageBundle(dir, platform, next, request);
}

/** Only the single platform writer owns this directory, including cleanup on aborted downloads. */
async function stageBundle(dir: string, platform: Platform, next: ReturnType<typeof bundle>, request: typeof fetch) {
  const stage = await mkdtemp(join(dir, '.staging-'));
  try {
    for (const file of next.files) await retrieve(stage, next.version, file, request);
    await commit(dir, stage, CHANNELS[platform].feed, next);
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
}
