/** Follow desktop releases only on production pods with the read-only channel projection. */
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { RequestHandler } from 'express';
import { DOWNLOADS_DIR } from '../../platform/paths.ts';
import { DESKTOP_CHANNELS, CHANNELS, REFRESH_MS } from './constants.ts';
import type { Platform } from './bundles.ts';
import { installBundle } from './repository.ts';

/** A deployment never follows feeds from a client-supplied URL or directory. */
const production = { channels: DESKTOP_CHANNELS, downloads: DOWNLOADS_DIR, request: fetch };

/** Keep the prior complete channel on projection errors, interrupted downloads or invalid hashes. */
async function refresh(platform: Platform, source: typeof production) {
  try {
    const feed = await readFile(join(source.channels, CHANNELS[platform].feed), 'utf8');
    await installBundle(source.downloads, platform, feed, source.request);
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn('Desktop refresh failed for %s. Retaining current files.', platform);
  }
}

/** Never overlap writers for a platform. The timer must not hold a draining server open. */
async function follow(platform: Platform, source: typeof production) {
  if (!existsSync(source.channels)) return;
  await refresh(platform, source);
  setTimeout(follow, REFRESH_MS, platform, source).unref();
}

/** On restart, hydrate the already published release before serving that platform's first download.
 * Other routes, the other installer and subsequent background updates never wait for it. */
export function followDesktopReleases(source = production): RequestHandler {
  const mac = follow('mac', source);
  const windows = follow('windows', source);
  return async (req, _res, next) => {
    if (/^\/(mac\/?|latest-mac\.yml|Oya\.Browser-[\d.]+-universal\.(dmg|zip))$/i.test(req.path)) await mac;
    if (/^\/(windows\/?|latest\.yml|Oya\.Browser-[\d.]+-x64\.exe)$/i.test(req.path)) await windows;
    next();
  };
}
