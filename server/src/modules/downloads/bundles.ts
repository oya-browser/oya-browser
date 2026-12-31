/** Release bundle contract shared by the Linux image builder, desktop publisher and production server. */
import { createHash } from 'node:crypto';
import { CHANNELS, MAX_ASSET, RECORD_LINES } from './constants.ts';

/** Only these two installers participate in desktop updates. */
export type Platform = keyof typeof CHANNELS;
/** Each file has a fixed name, the signed build's digest and a bounded expected size. */
export interface Asset {
  /** Filename only, derived from the version and platform. */
  name: string;
  /** Byte count reported by the packager. */
  size: number;
  /** The hash checked by electron-updater, in base64. */
  sha512: string;
}

/** Read only the stable numeric version, never a path or a URL. */
export function versionOfFeed(feed: string) {
  const match = /^version: (\d+\.\d+\.\d+)\r?\n/.exec(feed);
  if (!match || match[1].split('.').some(part => String(Number(part)) !== part || !Number.isSafeInteger(+part)))
    throw Error('Invalid desktop version.');
  return match[1];
}

/** Compare releases as numeric triples so e.g. patch 100 is newer than 99. */
export function compareVersions(left: string, right: string) {
  const other = right.split('.').map(Number);
  return left.split('.').map((n, i) => Number(n) - other[i]).find(Boolean) ?? 0;
}

/** Restrict each record to electron-builder's relative filename, SHA-512 and length. */
function asset(block: string, name: string): Asset {
  const match = /^ {2}- url: (\S+)\n {4}sha512: ([A-Za-z0-9+/]{86}==)\n {4}size: (\d+)$/.exec(block);
  if (!match || match[1] !== name) throw Error('Desktop feed and filenames disagree.');
  const size = Number(match[3]);
  if (!Number.isSafeInteger(size) || size <= 0 || size > MAX_ASSET) throw Error('Invalid desktop asset size.');
  return { name, size, sha512: match[2] };
}

/** Refuse extra YAML keys, incomplete pairs and mismatched legacy paths before making any network request. */
export function bundle(platform: Platform, feed: string) {
  const version = versionOfFeed(feed);
  const { suffixes } = CHANNELS[platform];
  const lines = feed.trimEnd().replaceAll('\r\n', '\n').split('\n');
  if (lines.shift() !== 'version: ' + version || lines.shift() !== 'files:') throw Error('Invalid desktop feed.');
  const files = suffixes.map(suffix => asset(lines.splice(0, RECORD_LINES).join('\n'), 'Oya.Browser-' + version + '-' + suffix));
  checkLegacy(lines, files[0]);
  return { version, files, feed };
}

/** Some updaters still use the legacy path and digest instead of the files array. */
function checkLegacy(lines: string[], primary: Asset) {
  if (lines.shift() !== 'path: ' + primary.name || lines.shift() !== 'sha512: ' + primary.sha512)
    throw Error('Mismatched desktop update target.');
  if (!/^releaseDate: '[0-9T:.Z-]+'$/.test(lines.shift() ?? '') || lines.length) throw Error('Invalid update metadata.');
}

/** Hash and bound the stream while writing it so invalid bytes never become a live installer. */
export async function* checked(bytes: AsyncIterable<Uint8Array>, file: Asset) {
  const hash = createHash('sha512');
  let remaining = file.size;
  for await (const chunk of bytes) {
    if ((remaining -= chunk.length) < 0) throw Error('Oversized desktop asset.');
    hash.update(chunk);
    yield chunk;
  }
  if (remaining !== 0 || hash.digest('base64') !== file.sha512) throw Error('Desktop asset verification failed.');
}
