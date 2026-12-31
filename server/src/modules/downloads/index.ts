/**
 * Stable download addresses: /download/mac and /download/windows always answer
 * with the newest installer, so instructions an agent follows (llms.txt, the
 * skill) never carry a version. They redirect into /downloads, where the file
 * is served and counted as before. Newest is found by scanning the downloads
 * folder, as the release workflow does; dev deploys ship no update manifests.
 */
import { readdir } from 'node:fs/promises';
import express, { Router, type Request, type Response } from 'express';
import { notFound, sendError } from '../../platform/errors.ts';
import { Status } from '../../platform/http-status.ts';
import { installedVersion } from './repository.ts';
export { followDesktopReleases } from './updates.ts';
import { DOWNLOADS_DIR } from '../../platform/paths.ts';

/** Each platform's installer, by the end of its file name. */
const SUFFIX: Record<string, string> = { mac: '-universal.dmg', windows: '-x64.exe' };
/** A release file's version, as electron-builder names it. */
const VERSION = /^Oya\.Browser-(\d+)\.(\d+)\.(\d+)-/;
/** Only the discontinued Linux desktop installer has no replacement download. */
const RETIRED_APPIMAGE = /^\/Oya\.Browser-\d+\.\d+\.\d+-x64\.AppImage$/;

/** The version triple in a release file's name, or null for any other file. */
const versionOf = (name: string) => VERSION.exec(name)?.slice(1).map(Number) ?? null;

/** Whether version a is newer than version b, compared part by part as numbers. */
function newer(a: number[], b: number[]) {
  const i = a.findIndex((part, at) => part !== b[at]);
  return i >= 0 && a[i] > b[i];
}

/** The files in `dir`, or none when it does not exist. */
const filesIn = (dir: string) => readdir(dir).catch(() => [] as string[]);

/** The newest installer for `platform` in `dir`, or null when there is none or the platform is unknown. */
export async function latestInstaller(dir: string, platform: string): Promise<string | null> {
  if (!Object.hasOwn(SUFFIX, platform)) return null;
  const names = await filesIn(dir);
  const version = await installedVersion(dir, platform as 'windows' | 'mac').catch(() => null);
  const committed = 'Oya.Browser-' + version + SUFFIX[platform];
  if (version && names.includes(committed)) return committed;
  return latestByName(names, platform);
}

/** Existing self-hosted directories may contain installers without update manifests. */
function latestByName(names: string[], platform: string) {
  const installers = names.filter((name) => name.endsWith(SUFFIX[platform]) && versionOf(name));
  return installers.reduce<string | null>(
    (best, name) => (!best || newer(versionOf(name), versionOf(best)) ? name : best),
    null,
  );
}

/** Redirects a request for a platform to its newest installer in `dir`, or answers 404. */
const redirectToLatest = (dir: string) => async (req: Request, res: Response) => {
  const name = await latestInstaller(dir, req.params.platform as string);
  if (!name) return sendError(res, notFound('installer'), req);
  res.redirect(Status.FOUND, `/downloads/${name}`);
};

/** The /download routes, reading installers from `dir` (the server's downloads folder unless a test passes its own). */
export function downloadRoutes(dir = DOWNLOADS_DIR) {
  return Router({ caseSensitive: true })
    .get('/', (_req, res) => res.redirect(Status.PERMANENT_REDIRECT, '/#download'))
    .get('/:platform', redirectToLatest(dir));
}

/** Serve any retained binaries first. Never redirect a missing Linux installer to HTML or a different platform. */
export function downloadFiles(dir = DOWNLOADS_DIR) {
  return Router({ caseSensitive: true })
    .use(express.static(dir))
    .get(RETIRED_APPIMAGE, (_req, res) => {
      res
        .status(Status.GONE)
        .type('text')
        .send('This Linux installer is retired. Get Oya for macOS or Windows at https://oyabrowser.com/#download');
    });
}
