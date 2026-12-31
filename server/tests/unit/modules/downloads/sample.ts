/** Minimal electron-builder fixture shared by the file repository and HTTP route checks. */
import { createHash } from 'node:crypto';

/** A complete release with a distinct three-byte file for each update and installer. */
export function sample(platform: string, version: string) {
  const suffixes = platform === 'mac' ? ['universal.zip', 'universal.dmg'] : ['x64.exe'];
  const data = Object.fromEntries(suffixes.map((name) => ['Oya.Browser-' + version + '-' + name, name.slice(-3)]));
  const names = Object.keys(data);
  const hash = (name: string) => createHash('sha512').update(data[name]).digest('base64');
  const records = names.map((name) => '  - url: ' + name + '\n    sha512: ' + hash(name) + '\n    size: 3\n');
  const legacy = 'path: ' + names[0] + '\nsha512: ' + hash(names[0]) + "\nreleaseDate: '2026-12-30T12:00:00.000Z'\n";
  const feed = 'version: ' + version + '\nfiles:\n' + records.join('') + legacy;
  const request = async (url) => new Response(data[url.split('/').pop()]);
  return { data, feed, request };
}
