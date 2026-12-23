/** Window-scoped password operations. Only the isolated top-frame grant may return a stored secret. */
import type { LoginCommand, LoginList, LoginReply, LoginEdit } from '../../shared/personal-logins.ts';
import type { WebContents } from 'electron';
import type { AppServices } from '../app/services.ts';
import type { Tab } from '../tabs/types.ts';
import { loginOwner, selected } from './access.ts';
import { OFFER_TIMEOUT_MS } from './constants.ts';
import { loginLabel, LoginError, upsert, type Login } from './entries.ts';
import { LoginDocuments } from './documents.ts';
import { LoginFill } from './fill.ts';
import { PasswordImport } from './import.ts';
import { relatedLogins, relatedOrigins } from './match.ts';
import { watchSignIn } from './offers.ts';
import { Selection } from './selection.ts';
import { SignInOffers } from './sign-in-offers.ts';
import type { LoginStore } from './store.ts';

export { LoginStore } from './store.ts';
export { AUTOMATION_PAUSED } from './constants.ts';

/** Every action on a previously displayed list presents the same ticket. */
type Action = Extract<LoginCommand, { /** Scope of the original consent. */ ticket: string }>;
/** The one press that fills what a sign-in offer named. */
type SignIn = Extract<LoginCommand, { /** Discriminant. */ op: 'sign-in' }>;

/** A site picker only ever sees the accounts that fit this site, even after an edit. Management lists by website. */
function visibleLogins(selection: Selection, rows: Login[]): LoginList {
  const { ticket, origin } = selection;
  const visible = origin ? relatedLogins(rows, origin) : rows.toSorted((a, b) => a.origin.localeCompare(b.origin));
  return { ticket, origin, rows: visible.map(loginLabel) };
}

/** Edits may neither copy a secret to a new site nor affect a hidden row. A new login is for the page itself. */
function edited(rows: Login[], entry: LoginEdit, origin?: string): Login[] {
  const allowed = origin && (entry?.id ? relatedOrigins(origin) : [origin]);
  if (allowed && !allowed.includes(entry?.origin)) throw new LoginError('invalid');
  return upsert(rows, entry);
}

/** Personal desktop credentials have no sync or general-purpose read path. Only an import sends logins on. */
export class PersonalLogins {
  /** Shared browser window registry. */
  private readonly root: AppServices;
  /** Repository exclusively owns durable state. */
  private readonly store: LoginStore;
  /** No cross-window consent or shared plaintext cache. */
  private readonly sessions = new Map<AppServices, Selection>();
  /** Isolated preload delivery is deliberately separate from the shell API. */
  private readonly fill: LoginFill;
  /** Record which documents were exposed to script-capable automation. */
  readonly documents: LoginDocuments;
  /** Offers saved accounts on sign-in pages. */
  private readonly offers: SignInOffers;
  /** Takes a password manager's export. */
  private readonly importer: PasswordImport;

  /** Build once in the main process. */
  constructor(root: AppServices, store: LoginStore) {
    this.root = root;
    this.store = store;
    this.fill = new LoginFill(root.electron.ipcMain, store);
    this.documents = new LoginDocuments(root.control);
    // After the documents: an offer asks them whether automation has had the page.
    this.offers = new SignInOffers(root, store);
    this.importer = new PasswordImport(store);
  }

  /** All routes to automation and recording share the same guard. */
  get protected(): boolean {
    return this.fill.exposed.active;
  }

  /** Dialog content from an exposed page belongs only to the person. */
  protects(page: import('electron').WebContents): boolean {
    return this.fill.exposed.has(page);
  }

  /** Security changes revoke even settings drafts immediately. */
  sync(): void {
    for (const session of this.sessions.values()) session.recheck();
    this.offers.refreshAll();
  }

  /** Explicit sign-out revokes every window before switching accounts. */
  reset(): void {
    for (const session of this.sessions.values()) session.close();
    this.offers.clear();
    this.store.forget();
  }

  /** Attach once to a native page. Resolve its actual owning window at gesture time. */
  watch(tab: Tab): void {
    this.documents.watch(tab.view.webContents);
    this.offers.watch(tab);
    watchSignIn(this.root, tab, (scope) => this.offer(scope));
  }

  /** A hint does not retain a password, force a save or disturb another dialog. */
  private offer(scope: AppServices): void {
    if (this.sessions.has(scope)) return;
    try {
      if (this.offers.knows(selected(scope).contents)) return;
      const reply = this.open(scope, true, OFFER_TIMEOUT_MS);
      scope.shell.send('personal-login-offer', reply);
    } catch {
      // A failed optional prompt must not affect browsing.
    }
  }

  /** Translate errors to fixed codes, never paths, native messages or passwords. */
  async run(scope: AppServices, command: LoginCommand): Promise<LoginReply> {
    try {
      return await this.dispatch(scope, command);
    } catch (error) {
      if (!(error instanceof LoginError)) return { error: 'storage' };
      return { error: error.code, ...(error.total ? { total: error.total } : {}) };
    }
  }

  /** Reject an unrecognized shell call before touching any saved entry. */
  private dispatch(scope: AppServices, command: LoginCommand): LoginReply | Promise<LoginReply> {
    if (command?.op === 'manage' || command?.op === 'pick') return this.open(scope, command.op === 'pick');
    if (command?.op === 'import') return this.takeFile(scope);
    if (command?.op === 'sign-in') return this.signIn(scope, command);
    if (command?.op === 'skip') return this.skip(scope, command.token);
    return this.withTicket(scope, command as Action);
  }

  /** The rest act on a list the person is looking at. */
  private withTicket(scope: AppServices, command: Action): LoginReply | Promise<LoginReply> {
    const session = this.sessions.get(scope);
    if (!session || !command || !('ticket' in command)) throw new LoginError('stale');
    session.require(command.ticket);
    if (command.op === 'dismiss') return this.dismiss(session);
    if (command.op === 'fill') return this.submit(session, command.id);
    return this.change(session, command);
  }

  /** New logins can match the page already in view. */
  private async takeFile(scope: AppServices): Promise<LoginReply> {
    const imported = await this.importer.run(scope);
    this.offers.refreshAll();
    return { imported };
  }

  /** The press on Fill is the consent: open a grant for this page, use it once, and leave no list behind. */
  private async signIn(scope: AppServices, { token, id }: SignIn): Promise<LoginReply> {
    const page = this.offers.settled(scope, token);
    this.open(scope, true);
    const session = this.sessions.get(scope)!;
    try {
      return await this.submit(session, id);
    } finally {
      this.finished(session, page);
    }
  }

  /** Ends this fill's own grant. A list the person opened meanwhile keeps its ticket and the keyboard. */
  private finished(session: Selection, page: WebContents): void {
    const current = this.sessions.get(session.scope) ?? session;
    session.close();
    if (current === session && !page.isDestroyed()) page.focus();
  }

  /** The shell page loaded, or loaded again: tell it what is on offer. */
  readonly shellLoaded = (scope: AppServices): void => this.offers.shellLoaded(scope);

  /** Put the offer away and give the page the keyboard back. */
  private skip(scope: AppServices, token: string): LoginReply {
    const page = this.offers.page(scope, token);
    this.offers.skip(scope, token);
    page.focus();
    return { done: true };
  }

  /** A new view replaces any outstanding ticket in this window only. */
  private open(scope: AppServices, picker: boolean, timeout?: number): LoginList {
    this.sessions.get(scope)?.close();
    const owner = loginOwner(scope);
    if (picker) selected(scope);
    const snapshot = this.store.read(owner);
    const session = new Selection(scope, owner, snapshot.revision, picker, timeout);
    this.track(session);
    return visibleLogins(session, snapshot.rows);
  }

  /** Every native cancellation removes this view before sending the renderer its invalidation. */
  private track(session: Selection): void {
    this.sessions.set(session.scope, session);
    session.signal.signal.addEventListener('abort', () => this.closed(session), { once: true });
    session.require(session.ticket);
  }

  /** An unrelated close event must not clear a replacement dialog's inputs. */
  private closed(session: Selection): void {
    this.sessions.delete(session.scope);
    session.scope.shell.send('personal-login-closed', session.ticket);
  }

  /** End a fill only after the isolated recipient confirms it. */
  private async submit(session: Selection, id: string): Promise<LoginReply> {
    const step = await this.fill.send(session, id);
    this.offers.took(session.request!.source.contents, id, step);
    return this.dismiss(session);
  }

  /** Discard a prompt without touching storage. */
  private dismiss(session: Selection): LoginReply {
    session.close();
    return { done: true };
  }

  /** Never merge across stale versions or permit a site picker to delete an unrelated login. */
  private change(session: Selection, command: Action): LoginList {
    const { owner, revision } = session;
    const rows = this.changedRows(session, command);
    session.require(session.ticket);
    const saved = this.store.write(owner, revision, rows);
    session.revision = saved.revision;
    this.offers.refreshAll();
    return visibleLogins(session, rows);
  }

  /** Reopen the file to reject concurrent changes before computing a replacement. */
  private changedRows(session: Selection, command: Action): Login[] {
    const { owner, revision, origin } = session;
    const snapshot = this.store.read(owner);
    if (snapshot.revision !== revision) throw new LoginError('stale');
    if (command.op === 'save') return edited(snapshot.rows, command.entry, origin);
    if (command.op === 'remove') return this.remove(snapshot.rows, command.id, origin);
    throw new LoginError('invalid');
  }

  /** Only management can remove credentials. */
  private remove(rows: Login[], id: string, origin?: string): Login[] {
    if (origin || !rows.some((row) => row.id === id)) throw new LoginError('invalid');
    return rows.filter((row) => row.id !== id);
  }
}
