/**
 * One passwords file for both places a login is needed: this device's encrypted vault, for the person to fill,
 * and the connected server's sealed store, for their agents. The local save comes first and stands on its own.
 */
import type { BrowserWindow } from 'electron';
import type { ImportSummary } from '../../shared/personal-logins.ts';
import type { AppServices } from '../app/services.ts';
import { ServerApi, readApiAnswer } from '../connection/server-api.ts';
import { loginOwner, vaultOwner } from './access.ts';
import { FOCUS_RETURN_MS, MAX_LOGINS, UPLOAD_TIMEOUT_MS } from './constants.ts';
import { LoginError } from './entries.ts';
import { incomingLogins, merged, type Incoming } from './merge.ts';
import { choosePasswordFile, readPasswordFile } from './password-file.ts';
import type { LoginOwner, LoginStore } from './store.ts';

/** The account and profile the person was in when they pressed Import. */
interface Bound {
  /** The window that asked. */
  scope: AppServices;
  /** Whose vault. */
  owner: LoginOwner;
  /** A switch away and back is still a switch. */
  epoch: symbol;
}

/** The logins as the server takes them. */
const entriesOf = (logins: Incoming[]) =>
  logins.map(({ origin, username, password }) => ({ url: origin, username, password }));

/** Sends the logins for this browser's profile. The server keeps one per website, the first listed. */
async function sent(api: ServerApi, logins: Incoming[]): Promise<ImportSummary['agents']> {
  const res = await api.postToBrowser('credentials/import', { entries: entriesOf(logins) }, UPLOAD_TIMEOUT_MS);
  const { imported } = (await readApiAnswer(res)) as { /** Websites it kept a login for. */ imported: number };
  return { sites: imported };
}

/** The dialog and the file read take time: refuse to save or send for an account that is no longer this one. */
function requireBound({ scope, owner, epoch }: Bound): void {
  const live = vaultOwner(scope);
  const same = live.account === owner.account && live.partition === owner.partition;
  if (!same || epoch !== scope.persona.policyEpoch) throw new LoginError('stale');
}

/** Waits, briefly, for the window to have focus again: the saved list opens only in a focused window. */
async function focusReturned(win: BrowserWindow | null | undefined): Promise<void> {
  if (!win || win.isDestroyed() || win.isFocused()) return;
  const { promise, resolve } = Promise.withResolvers<void>();
  const done = () => resolve();
  const timer = setTimeout(done, FOCUS_RETURN_MS);
  win.once('focus', done);
  await promise;
  clearTimeout(timer);
  win.removeListener('focus', done);
}

/** Imports a passwords export the person chooses. */
export class PasswordImport {
  /** The one writer of the vault. */
  private readonly store: LoginStore;

  /** Shares the repository with the rest of the feature, so its label cache stays true. */
  constructor(store: LoginStore) {
    this.store = store;
  }

  /** Asks for the file and takes its logins: the counts, or null when the person cancelled. */
  async run(scope: AppServices): Promise<ImportSummary | null> {
    const bound = { scope, owner: loginOwner(scope), epoch: scope.persona.policyEpoch };
    // A locked keychain is said before the person goes looking for a file.
    this.store.read(bound.owner);
    try {
      const file = await choosePasswordFile(scope);
      return file ? await this.take(bound, file) : null;
    } finally {
      await focusReturned(scope.shell.window);
    }
  }

  /** Saves here first; only what was saved is sent on. */
  private async take(bound: Bound, file: string): Promise<ImportSummary> {
    const { logins, skipped } = incomingLogins(await readPasswordFile(file));
    requireBound(bound);
    const counts = this.save(bound.owner, logins);
    return { ...counts, skipped, ...(logins.length ? { agents: await this.share(bound, logins) } : {}) };
  }

  /** All or nothing, in one write. An import that changes nothing writes nothing. */
  private save(owner: LoginOwner, logins: Incoming[]): Omit<ImportSummary, 'skipped' | 'agents'> {
    const { revision, rows } = this.store.read(owner);
    const { rows: next, ...counts } = merged(rows, logins);
    if (next.length > MAX_LOGINS) throw new LoginError('capacity', next.length);
    if (counts.added || counts.updated) this.store.write(owner, revision, next);
    return counts;
  }

  /** Tells the agents' side how it went. Any failure leaves the local save alone: importing again is the retry. */
  private share({ scope }: Bound, logins: Incoming[]): ImportSummary['agents'] | Promise<ImportSummary['agents']> {
    const api = new ServerApi(scope);
    return api.canCall() ? sent(api, logins).catch(() => 'unconfirmed' as const) : 'offline';
  }
}
