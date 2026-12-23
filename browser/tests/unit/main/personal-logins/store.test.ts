/** Exercise real vault encryption and atomic replacement with an ephemeral keychain and synthetic inputs. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { vaultFixture } from '../../support/login-vault.ts';
import { randomUUID } from 'node:crypto';
import { LoginStore } from '../../../../src/main/personal-logins/store.ts';
import { MAX_FILE_BYTES } from '../../../../src/main/personal-logins/constants.ts';
import { upsert } from '../../../../src/main/personal-logins/entries.ts';

const owner = { account: randomUUID(), partition: randomUUID() };
const entry = { origin: 'https://fixture.invalid', username: randomUUID(), password: randomUUID() };
const rows = upsert([], entry);

/** Inspect every persisted byte, including a write interrupted before rename. */
function verifySealed(file: string) {
  const data = fs.readFileSync(file);
  if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  for (const marker of [...Object.values(owner), ...Object.values(entry)]) {
    assert.equal(data.includes(marker), false);
    assert.equal(file.includes(marker), false);
  }
}

test('a new process with the same keychain can read the encrypted file; a different keychain cannot', (t) => {
  const { root, safe, store, files } = vaultFixture(t);
  store.write(owner, '', rows);
  verifySealed(files()[0]);
  assert.equal(new LoginStore(root, safe).read(owner).rows[0].password === entry.password, true);
  assert.throws(() => new LoginStore(root, vaultFixture(t).safe).read(owner));
});

test('interrupted replacement leaves only the original ciphertext and never stages plaintext', (t) => {
  const { store, files } = vaultFixture(t);
  const first = store.write(owner, '', rows);
  let staged = false;
  t.mock.method(fs, 'renameSync', (file: string) => {
    verifySealed(file);
    staged = true;
    throw new Error('interrupted');
  });
  assert.throws(() => store.write(owner, first.revision, rows), /interrupted/);
  assert.ok(staged);
  assert.equal(files().length, 1);
  assert.equal(store.read(owner).revision, first.revision);
});

test('a missing keychain and basic_text both fail closed before writing anything', (t) => {
  const { root, safe, files } = vaultFixture(t);
  for (const backend of [
    null,
    { ...safe, isEncryptionAvailable: () => false },
    { ...safe, getSelectedStorageBackend: () => 'basic_text' as const },
  ]) {
    const store = new LoginStore(root, backend);
    assert.throws(() => store.write(owner, '', rows), /locked/);
    assert.throws(() => store.read(owner), /locked/);
  }
  assert.equal(files().length, 0);
});

test('locking the keychain blocks replacement and reading until it is available again', (t) => {
  const { safe, store } = vaultFixture(t);
  const first = store.write(owner, '', rows);
  safe.isEncryptionAvailable = () => false;
  assert.throws(() => store.write(owner, first.revision, []), /locked/);
  assert.throws(() => store.read(owner), /locked/);
  safe.isEncryptionAvailable = () => true;
  assert.equal(store.read(owner).revision, first.revision);
});

test('damaged ciphertext is never replaced even by a fresh writer', (t) => {
  const { store, files } = vaultFixture(t);
  store.write(owner, '', rows);
  const file = files()[0];
  const bytes = fs.readFileSync(file);
  bytes[bytes.length - 1] ^= 1;
  fs.writeFileSync(file, bytes);
  assert.throws(() => store.read(owner));
  assert.throws(() => store.write(owner, '', []));
  assert.ok(fs.readFileSync(file).equals(bytes));
});

test('a vault link is neither read nor replaced, even if its target is missing', (t) => {
  const { store, files } = vaultFixture(t);
  const first = store.write(owner, '', rows);
  const [file] = files();
  const target = file + '.original';
  fs.renameSync(file, target);
  fs.symlinkSync(target, file);
  assert.throws(() => store.read(owner), /storage/);
  assert.throws(() => store.write(owner, first.revision, []), /storage/);
  fs.unlinkSync(target);
  assert.throws(() => store.write(owner, '', []), /storage/);
  assert.ok(fs.lstatSync(file).isSymbolicLink());
});

test('a nonregular vault never becomes a new empty login list', (t) => {
  const { store, files } = vaultFixture(t);
  store.write(owner, '', rows);
  const [file] = files();
  fs.unlinkSync(file);
  fs.mkdirSync(file);
  assert.throws(() => store.write(owner, '', []), /storage/);
  assert.ok(fs.statSync(file).isDirectory());
});

test('an oversized vault is refused before reading its contents', (t) => {
  const { store, files } = vaultFixture(t);
  store.write(owner, '', rows);
  fs.truncateSync(files()[0], MAX_FILE_BYTES + 1);
  const read = t.mock.method(fs, 'readSync');
  assert.throws(() => store.read(owner), /storage/);
  assert.equal(read.mock.callCount(), 0);
});

test('growth during a bounded read blocks replacement and a restored vault can be retried', (t) => {
  const { store, files } = vaultFixture(t);
  const first = store.write(owner, '', rows);
  const [file] = files();
  const size = fs.statSync(file).size;
  const read = fs.readSync;
  t.mock.method(
    fs,
    'readSync',
    (fd: number, buffer: Buffer) => {
      assert.equal(buffer.length, size);
      fs.appendFileSync(file, 'x');
      return read(fd, buffer);
    },
    { times: 1 },
  );
  assert.throws(() => store.write(owner, first.revision, []), /storage/);
  assert.equal(fs.statSync(file).size, size + 1);
  fs.truncateSync(file, size);
  store.write(owner, first.revision, []);
  assert.deepEqual(store.read(owner).rows, []);
});

test('a restore during a save survives the stale writer and permits a fresh retry', (t) => {
  const { store, files } = vaultFixture(t);
  const first = store.write(owner, '', []);
  const [file] = files();
  const original = fs.readFileSync(file);
  const restored = store.write(owner, first.revision, rows);
  const backup = file + '.backup';
  fs.renameSync(file, backup);
  fs.writeFileSync(file, original);
  const read = fs.readSync;
  t.mock.method(
    fs,
    'readSync',
    (fd: number, buffer: Buffer) => {
      const length = read(fd, buffer);
      fs.renameSync(backup, file);
      return length;
    },
    { times: 1 },
  );
  assert.throws(() => store.write(owner, first.revision, []), /storage/);
  assert.deepEqual(store.read(owner), restored);
  store.write(owner, restored.revision, []);
  assert.deepEqual(store.read(owner).rows, []);
});

test('a short read closes the descriptor without accepting a partial vault', (t) => {
  const { store } = vaultFixture(t);
  const first = store.write(owner, '', rows);
  const close = t.mock.method(fs, 'closeSync');
  t.mock.method(fs, 'readSync', () => 0, { times: 1 });
  assert.throws(() => store.read(owner), /storage/);
  assert.equal(close.mock.callCount(), 1);
  assert.equal(store.read(owner).revision, first.revision);
});

test('renaming a file cannot move a login across accounts or profiles', (t) => {
  const { store, files } = vaultFixture(t);
  store.write(owner, '', rows);
  const [original] = files();
  for (const other of [
    { ...owner, partition: randomUUID() },
    { ...owner, account: randomUUID() },
  ]) {
    assert.equal(store.read(other).rows.length, 0);
    store.write(other, '', []);
    const copy = files().find((f) => f !== original)!;
    fs.copyFileSync(original, copy);
    assert.throws(() => store.read(other), /storage/);
    fs.unlinkSync(copy);
  }
});

test('stale edits cannot resurrect a deleted login', (t) => {
  const { store } = vaultFixture(t);
  const first = store.write(owner, '', rows);
  store.write(owner, first.revision, []);
  assert.throws(() => store.write(owner, first.revision, rows), /stale/);
  assert.equal(store.read(owner).rows.length, 0);
});

test('labels are read once, hold no password, follow each write and are forgotten on sign-out', (t) => {
  const { root, safe, store } = vaultFixture(t);
  store.write(owner, '', rows);
  const fresh = new LoginStore(root, safe);
  const reads = t.mock.method(fresh, 'read');
  assert.deepEqual(Object.keys(fresh.labels(owner)[0]).sort(), ['id', 'origin', 'username']);
  fresh.labels(owner);
  assert.equal(reads.mock.callCount(), 1);
  fresh.write(owner, fresh.read(owner).revision, []);
  assert.deepEqual(fresh.labels(owner), []);
  fresh.forget();
  const before = reads.mock.callCount();
  fresh.labels(owner);
  assert.equal(reads.mock.callCount(), before + 1);
});
