/** Security upgrades must preserve the actual glob and archive paths used by desktop packaging. */
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { promisify } = require('node:util');
const { setTimeout: sleep } = require('node:timers/promises');
const glob = require('glob');
const asar = require('@electron/asar');
const { patch } = require('../../../build/minimatch-compat.cjs');

/** The package whose postinstall adapts legacy packaging callers. */
const browser = path.resolve(__dirname, '../../..');
/** How long, and how often, to look for the archive's last bytes. */
const FLUSH_TRIES = 200;
const FLUSH_MS = 10;
/** A packed file's text. asar resolves before its last write reaches the disk, so an early read finds zeros. */
async function packed(archive, name) {
  const read = () => asar.extractFile(archive, name).toString();
  for (let tries = 0; tries < FLUSH_TRIES && read().startsWith('\0'); tries++) await sleep(FLUSH_MS);
  return read();
}
/** A real directory tree makes missing or extra packaged files observable. */
function tree(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'oya-minimatch-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  for (const name of ['one.js', 'two.ts', '.hidden.js', 'nested/three.js', 'nested/skip.txt']) {
    fs.mkdirSync(path.dirname(path.join(directory, name)), { recursive: true });
    fs.writeFileSync(path.join(directory, name), name);
  }
  return directory;
}

test('patched minimatch preserves sync and async legacy glob selection', async (t) => {
  const cwd = tree(t);
  for (const [pattern, options, expected] of [
    ['*.js', {}, ['one.js']],
    ['*.js', { dot: true }, ['.hidden.js', 'one.js']],
    ['*.{js,ts}', {}, ['one.js', 'two.ts']],
    ['@(one|two).*', {}, ['one.js', 'two.ts']],
    ['!(*.ts)', { nodir: true }, ['one.js']],
    ['**/*.js', {}, ['nested/three.js', 'one.js']],
    ['**/*', { nodir: true, ignore: '**/*.txt' }, ['nested/three.js', 'one.js', 'two.ts']],
  ]) {
    assert.deepEqual(glob.sync(pattern, { cwd, ...options }).sort(), expected);
    assert.deepEqual((await promisify(glob)(pattern, { cwd, ...options })).sort(), expected);
  }
});

test('ASAR packs selected files and excludes ignored private files', async (t) => {
  const cwd = tree(t);
  const archive = path.join(cwd, 'fixture.asar');
  await asar.createPackageWithOptions(cwd, archive, { globOptions: { ignore: ['**/*.txt', '**/.hidden.js'] } });
  assert.deepEqual(asar.listPackage(archive).sort(), ['/nested', '/nested/three.js', '/one.js', '/two.ts']);
  assert.equal(await packed(archive, 'one.js'), 'one.js');
});

test('the updated adapter keeps the ESM matcher separate from legacy CommonJS callers', async () => {
  const esm = await import('minimatch');
  const legacy = require('minimatch');
  assert.equal(typeof legacy, 'function');
  assert.equal(typeof esm.minimatch, 'function');
  assert.notEqual(esm.Minimatch, legacy.Minimatch);
  assert.equal(esm.minimatch('one.js', '*.js'), true);
  assert.equal(legacy('one.js', '*.js'), true);
});

test('repeated installation leaves the reviewed adapter unchanged', () => {
  const entry = require.resolve('minimatch');
  const before = fs.readFileSync(entry, 'utf8');
  patch(browser);
  patch(browser);
  assert.equal(fs.readFileSync(entry, 'utf8'), before);
});

test('production installs without development tooling require no adapter', (t) => {
  assert.doesNotThrow(() => patch(tree(t)));
});

test('a replacement at the manifest path cannot receive edits meant for the validated dependency', (t) => {
  const cwd = tree(t);
  const root = path.join(cwd, 'node_modules/minimatch');
  const file = path.join(root, 'package.json');
  const original = path.join(root, 'original.json');
  const read = fs.readFileSync;
  const metadata = JSON.parse(read(path.join(browser, 'node_modules/minimatch/package.json'), 'utf8'));
  fs.mkdirSync(path.join(root, 'dist/commonjs'), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ ...metadata, description: 'déjà vu' }, null, 4));
  const capture = t.mock.method(fs, 'readFileSync', (...args) => {
    const bytes = read(...args);
    capture.mock.restore();
    fs.renameSync(file, original);
    fs.writeFileSync(file, 'replacement');
    return bytes;
  });
  patch(cwd);
  assert.equal(read(file, 'utf8'), 'replacement');
  const updated = JSON.parse(read(original, 'utf8'));
  assert.equal(updated.description, 'déjà vu');
  assert.equal(updated.exports['.'].require.default, './dist/commonjs/oya-compat.cjs');
});

test('an unreviewed minimatch version is refused before any source mutation', (t) => {
  const cwd = tree(t);
  const dependency = path.join(cwd, 'node_modules/minimatch');
  fs.mkdirSync(dependency, { recursive: true });
  fs.writeFileSync(path.join(dependency, 'package.json'), JSON.stringify({ version: '12.0.0', main: 'index.js' }));
  fs.writeFileSync(path.join(dependency, 'index.js'), 'module.exports = {};');
  assert.throws(() => patch(cwd), /Review the minimatch/);
  assert.equal(fs.readFileSync(path.join(dependency, 'index.js'), 'utf8'), 'module.exports = {};');
});
