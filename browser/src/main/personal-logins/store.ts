/** Only OS-encrypted bytes ever reach disk. Unreadable vaults cannot be mistaken for empty ones. */
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { keychain, openVault, sealVault } from './cipher.ts';
import type { Sealer } from '../app/config-store.ts';
import { PRIVATE_FILE_MODE } from '../app/constants.ts';
import { LoginError, loginLabel, validRows, type Login } from './entries.ts';
import type { LoginLabel } from '../../shared/personal-logins.ts';
import { LOGIN_DIRECTORY, LOGIN_REVISION, MAX_FILE_BYTES, VAULT_MODE } from './constants.ts';

/** Bound to both the server account and the actual Electron partition. */
export interface LoginOwner {
  /** Opaque account key from saved-accounts. */
  account: string;
  /** Active persona's storage partition. */
  partition: string;
}

/** An optimistic revision prevents one window overwriting another window's edit. */
export interface LoginSnapshot {
  /** Rotates on every successful mutation, including deletion of the final row. */
  revision: string;
  /** Never returned by the shell IPC. */
  rows: Login[];
}

/** The encrypted envelope also identifies its owner so moving files cannot transfer passwords. */
interface Vault extends LoginSnapshot, LoginOwner {
  /** Unknown formats must be preserved intact. */
  version: number;
}

/** Only an absent entry is an empty vault. A dangling link can also make open fail with ENOENT on Windows. */
function openFile(file: string): number | undefined {
  const { O_RDONLY, O_NOFOLLOW, O_NONBLOCK } = fs.constants;
  try {
    return fs.openSync(file, O_RDONLY | O_NOFOLLOW | O_NONBLOCK);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT' && !fs.lstatSync(file, { throwIfNoEntry: false })) return;
    throw new LoginError('storage');
  }
}

/** An atomic restore keeps the previous descriptor valid but changes which file a save would replace. */
function verifyVaultEntry(file: string, stat: fs.BigIntStats): void {
  const entry = fs.lstatSync(file, { bigint: true, throwIfNoEntry: false });
  if (!entry?.isFile() || stat.dev !== entry.dev || stat.ino !== entry.ino) throw new LoginError('storage');
}

/** Check the opened file before allocating. Windows lacks O_NOFOLLOW, so verify the directory entry too. */
function inspectFile(file: string, descriptor: number): fs.BigIntStats {
  const stat = fs.fstatSync(descriptor, { bigint: true });
  if (!stat.isFile() || !stat.size || stat.size > MAX_FILE_BYTES) throw new LoginError('storage');
  if (!fs.constants.O_NOFOLLOW) verifyVaultEntry(file, stat);
  return stat;
}

/** Read at most the validated size. Never decode a partial or growing vault as a complete snapshot. */
function readVaultSnapshot(file: string, descriptor: number): Buffer {
  const before = inspectFile(file, descriptor);
  const bytes = Buffer.alloc(Number(before.size));
  const read = fs.readSync(descriptor, bytes);
  const after = fs.fstatSync(descriptor, { bigint: true });
  if (read !== bytes.length || after.size !== before.size || after.mtimeNs !== before.mtimeNs)
    throw new LoginError('storage');
  verifyVaultEntry(file, before);
  return bytes;
}

/** Keep validation and reads on the same open file across concurrent renames. */
function readBytes(file: string): Buffer | undefined {
  const descriptor = openFile(file);
  if (descriptor === undefined) return;
  try {
    return readVaultSnapshot(file, descriptor);
  } finally {
    fs.closeSync(descriptor);
  }
}

/** Create and rename in the same directory. Never unlink someone else's file on an exclusive-create failure. */
function replace(file: string, bytes: Buffer): void {
  const temporary = file + '.' + randomUUID() + '.tmp';
  const descriptor = fs.openSync(temporary, 'wx', PRIVATE_FILE_MODE);
  try {
    writeEncrypted(descriptor, bytes);
    fs.renameSync(temporary, file);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
}

/** Finish the encrypted payload before publishing the replacement name. */
function writeEncrypted(descriptor: number, bytes: Buffer): void {
  try {
    fs.writeFileSync(descriptor, bytes);
    fs.fsyncSync(descriptor);
  } finally {
    fs.closeSync(descriptor);
  }
}

/** No cached passwords and no plaintext fallback or initialization over existing unreadable data. */
export class LoginStore {
  /** The app's private data folder. */
  private readonly folder: string;
  /** Electron supplies its system-backed encryption provider after app readiness. */
  private readonly safe: Sealer;
  /** Labels alone, so asking whether a page has a saved login never decrypts the vault again. */
  private readonly known = new Map<string, LoginLabel[]>();

  /** The composition root supplies a private directory and keychain, tests supply scratch equivalents. */
  constructor(directory: string, safe: Sealer) {
    this.folder = path.join(directory, LOGIN_DIRECTORY);
    this.safe = safe;
  }

  /** No account labels, usernames or website names in the file name. */
  private file(owner: LoginOwner): string {
    const key = createHash('sha256')
      .update(JSON.stringify([owner.account, owner.partition]))
      .digest('hex');
    return path.join(this.folder, key + '.bin');
  }

  /** Only an absent file creates an empty view. A locked keychain or damaged file is an error. */
  read(owner: LoginOwner): LoginSnapshot {
    keychain(this.safe);
    const bytes = readBytes(this.file(owner));
    if (!bytes) return { revision: '', rows: [] };
    return this.decode(bytes, owner);
  }

  /** Which accounts exist. This store is the only writer, so labels hold until the next write; a failure is not kept. */
  labels(owner: LoginOwner): LoginLabel[] {
    const file = this.file(owner);
    const labels = this.known.get(file) ?? this.read(owner).rows.map(loginLabel);
    this.known.set(file, labels);
    return labels;
  }

  /** Sign-out leaves no account names in memory. */
  forget(): void {
    this.known.clear();
  }

  /** A moved file or unsupported envelope must not be replaced with an empty list. */
  private decode(bytes: Buffer, owner: LoginOwner): LoginSnapshot {
    const vault = openVault(this.safe, bytes) as Vault;
    if (vault?.version !== LOGIN_REVISION || vault.account !== owner.account || vault.partition !== owner.partition)
      throw new LoginError('storage');
    if (!validRows(vault.rows) || typeof vault.revision !== 'string' || !vault.revision)
      throw new LoginError('storage');
    return { revision: vault.revision, rows: vault.rows };
  }

  /** Labels follow the file only once it is in place. */
  private publish(file: string, encrypted: Buffer, rows: Login[]): void {
    fs.mkdirSync(this.folder, { recursive: true, mode: VAULT_MODE });
    replace(file, encrypted);
    this.known.set(file, rows.map(loginLabel));
  }

  /** All writers run synchronously in this application's single main process. Reject stale edits. */
  write(owner: LoginOwner, revision: string, rows: Login[]): LoginSnapshot {
    if (this.read(owner).revision !== revision) throw new LoginError('stale');
    if (!validRows(rows)) throw new LoginError('invalid');
    const snapshot = { rows, revision: randomUUID() };
    const encrypted = sealVault(this.safe, { ...owner, ...snapshot, version: LOGIN_REVISION });
    if (!encrypted.length || encrypted.length > MAX_FILE_BYTES) throw new LoginError('limit');
    this.publish(this.file(owner), encrypted, rows);
    return snapshot;
  }
}
