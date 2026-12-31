/** Publish exactly the signed files of this run, then promote each complete platform independently. */
import { createReadStream } from 'node:fs';
import { appendFile, readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { bundle, checked } from '../../server/src/modules/downloads/bundles.ts';
import { CHANNELS, RELEASES, TRANSFER_MS } from '../../server/src/modules/downloads/constants.ts';
import { kubernetes } from '../warm-pool/release/api.mjs';
import { advance, confirm, liveFeed } from './channels.mjs';
import { pathToFileURL } from 'node:url';

/** Verify every signed file against the updater feed, never a glob containing unrelated files. */
export async function signedBundle(dir, platform, tag) {
  const feed = await readFile(join(dir, CHANNELS[platform].feed), 'utf8');
  const release = bundle(platform, feed);
  if ('v' + release.version !== tag) throw Error('Packaged desktop version differs from the deployed tag.');
  for (const file of release.files) await verify(createReadStream(join(dir, file.name)), file);
  return release;
}

/** Drain the verifier without buffering the whole installer. */
async function verify(stream, file) {
  for await (const _chunk of checked(stream, file)) {
    /* checked validates on EOF */
  }
}

/** A retry may reuse files already uploaded. Never overwrite a published version's bytes. */
function upload(dir, tag, names) {
  const gh = (...args) => execFileSync('gh', ['release', ...args], { timeout: TRANSFER_MS, encoding: 'utf8' });
  const release = JSON.parse(gh('view', tag, '--json', 'assets,isDraft,isPrerelease'));
  if (release.isDraft || release.isPrerelease) throw Error('Desktop publishing requires a public stable release.');
  const pending = names.filter((name) => !release.assets.some((asset) => asset.name === name));
  if (pending.length) gh('upload', tag, ...pending.map((name) => join(dir, name)));
}

/** Verify anonymous access before advertising this feed to deployed servers. */
async function available(tag, name, request) {
  const response = await request(RELEASES + tag + '/' + name, { signal: AbortSignal.timeout(TRANSFER_MS) });
  if (!response.ok) throw Error('A desktop release asset is unavailable.');
  return response;
}

/** Reused or partially uploaded binaries must match this run's signed artifact byte for byte. */
export async function publishFiles(dir, platform, tag, request = fetch, put = upload) {
  const { feed, files } = await signedBundle(dir, platform, tag);
  const manifest = CHANNELS[platform].feed;
  put(
    dir,
    tag,
    files.map((file) => file.name),
  );
  for (const file of files) await verify((await available(tag, file.name, request)).body, file);
  put(dir, tag, [manifest]);
  if ((await (await available(tag, manifest, request)).text()) !== feed) throw Error('Published feed mismatch.');
  return feed;
}

/** Promotion is per platform. A failed notarization cannot move the Mac channel or hold back Windows. */
async function publish(api, platform) {
  const dir = join(process.env.RUNNER_TEMP, 'signed', 'desktop-' + platform);
  const tag = process.env.GITHUB_REF_NAME;
  const live = await liveFeed(platform);
  const feed = await publishFiles(dir, platform, tag);
  const state = await advance(api, platform, feed, live);
  const result = state === 'superseded' ? state : await confirm(platform, feed);
  const message =
    result === 'superseded' ? 'Skipped publication. A newer version is live.' : 'Installer and update feed are live.';
  await appendFile(process.env.GITHUB_STEP_SUMMARY, platform + ' ' + tag + ' — ' + message + '\n');
}

/** Wait for both attempts before reporting a failure. A retry can finish either channel. */
async function main() {
  const api = await kubernetes();
  const platforms = Object.keys(CHANNELS).filter((key) => process.env[key.toUpperCase() + '_RESULT'] === 'success');
  const results = await Promise.allSettled(platforms.map((platform) => publish(api, platform)));
  if (!platforms.length || results.some((r) => r.status === 'rejected')) {
    throw Error('Could not verify every desktop release. Check signed assets and live feeds, then re-run failed jobs.');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
