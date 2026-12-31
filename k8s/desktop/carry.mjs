/** Preserve the last working installer and feed per platform, including during recovery from a site outage. */
import { openAsBlob } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { installBundle } from '../../server/src/modules/downloads/repository.ts';
import { versionOfFeed } from '../../server/src/modules/downloads/bundles.ts';
import { CHANNELS, RELEASES, TRANSFER_MS } from '../../server/src/modules/downloads/constants.ts';
import { liveFeed } from './channels.mjs';

/** The website identifies the active release. Only the official repository supplies trusted hashes and bytes. */
export async function carryLive(dir, platform, request = fetch) {
  const live = await liveFeed(platform, request);
  const url = RELEASES + 'v' + versionOfFeed(live) + '/' + CHANNELS[platform].feed;
  const release = await request(url, { signal: AbortSignal.timeout(TRANSFER_MS) });
  if (!release.ok || (await release.text()) !== live) throw Error('Live feed differs from the official release.');
  await installBundle(dir, platform, live, request);
}

/** On recovery use the previous image, still subject to the same file and hash checks. */
async function carry(platform, backup) {
  const dir = 'server/downloads';
  if (!backup) return carryLive(dir, platform);
  const feed = await readFile(join(backup, CHANNELS[platform].feed), 'utf8');
  const source = async (url) => new Response(await openAsBlob(join(backup, new URL(url).pathname.split('/').pop())));
  await installBundle(dir, platform, feed, source);
}

/** Let both platform transfers settle before falling back to a prior image. */
async function main() {
  const results = await Promise.allSettled(Object.keys(CHANNELS).map((key) => carry(key, process.argv[2])));
  if (results.some((result) => result.status === 'rejected'))
    throw Error('Could not retain complete desktop downloads.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
