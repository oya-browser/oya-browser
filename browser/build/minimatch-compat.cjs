/** Preserve the legacy tooling interfaces around minimatch's patched, nonrecursive matcher. */
const fs = require('node:fs');
const path = require('node:path');

/** The reviewed upstream release; upgrades must recheck these compatibility interfaces. */
const VERSION = '11.0.31';
const COMMONJS = './dist/commonjs/index.min.js';
const ESM = './dist/esm/index.min.js';
const WRAPPER = './dist/commonjs/oya-compat.cjs';
/** Runs inside minimatch's CommonJS module, preserving its ESM implementation unchanged. */
function compatibility(api) {
  const parse = api.Minimatch.prototype.parse;
  api.Minimatch.prototype.parse = function (pattern) {
    const result = parse.call(this, pattern);
    if (!result || typeof result !== 'object' || typeof result.test !== 'function') return result;
    result._glob = pattern;
    result[Symbol.match] = (input) => (result.test(String(input)) ? [input] : null);
    return result;
  };
  return Object.assign(api.minimatch, api);
}

/** Node's module-sync condition now precedes require. Direct only CommonJS callers through the adapter. */
function route(metadata) {
  const entry = metadata.exports?.['.'];
  const target = entry?.require?.default;
  if (metadata.version !== VERSION || entry?.import?.default !== ESM ||
      ![COMMONJS, WRAPPER].includes(target) || (target === COMMONJS && entry['module-sync']?.default !== ESM))
    throw Error('Review the minimatch compatibility adapter before upgrading');
  delete entry['module-sync'];
  entry.require.default = WRAPPER;
}

/** Production installs may omit the tooling. Permission and parsing errors still fail the install. */
function openManifest(root) {
  try {
    return fs.openSync(path.join(root, 'package.json'), 'r+');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return null;
  }
}

/** Read and write the same open file. The preceding read left the shared cursor at EOF. */
function writeManifest(fd, metadata) {
  const bytes = Buffer.from(JSON.stringify(metadata, null, 2) + '\n');
  let offset = 0;
  while (offset < bytes.length) {
    const written = fs.writeSync(fd, bytes, offset, bytes.length - offset, offset);
    if (!written) throw Error('Could not update the minimatch manifest');
    offset += written;
  }
  fs.ftruncateSync(fd, bytes.length);
}

/** Leave both upstream implementations intact. Switch the manifest only after writing the wrapper. */
function install(root, fd) {
  const metadata = JSON.parse(fs.readFileSync(fd, 'utf8'));
  route(metadata);
  const body = `/** Keep legacy glob callers callable. */\nmodule.exports = (${compatibility.toString()})(require('./index.min.js'));\n`;
  fs.writeFileSync(path.join(root, WRAPPER), body);
  writeManifest(fd, metadata);
}

/** Hold the reviewed manifest open across validation and installation, even on a repeat install. */
function patch(directory) {
  const root = path.join(directory, 'node_modules/minimatch');
  const fd = openManifest(root);
  if (fd === null) return;
  try {
    install(root, fd);
  } finally {
    fs.closeSync(fd);
  }
}

if (require.main === module) patch(process.cwd());
module.exports = { patch };
