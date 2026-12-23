/**
 * "Sign in as …?" under the toolbar, when the page in view shows a sign-in form this device has a login for.
 * An offer holds account names only. Nothing reaches the page until the person presses Fill, which goes through
 * the same one-use grant as the key menu.
 */
import { randomUUID } from 'node:crypto';
import type { Input, IpcMainEvent, WebContents } from 'electron';
import {
  LOGIN_FILL,
  OFFER_SETTLE_MS,
  type LoginLabel,
  type LoginStep,
  type SignInOffer,
} from '../../shared/personal-logins.ts';
import type { AppServices } from '../app/services.ts';
import type { Tab } from '../tabs/types.ts';
import { personal, selected, vaultOwner } from './access.ts';
import { LoginError, site } from './entries.ts';
import { relatedLogins } from './match.ts';
import type { LoginStore } from './store.ts';

/** What is known of one page's current document. */
interface PageState {
  /** Its tab, to find the window it is in now. */
  tab: Tab;
  /** Names this document's offer, so a late click cannot act on the next page. */
  token: string;
  /** The form its preload last reported. */
  step: LoginStep | null;
  /** Its preload was asked to look for a form. Pages with no saved login never are. */
  armed: boolean;
  /** The vault could not be read: not asked again until the next page, so a locked keychain is not hammered. */
  blocked: boolean;
  /** The person put the offer away. */
  dismissed: boolean;
  /** The step already filled here. */
  done?: LoginStep;
  /** The login last filled in this tab: kept across pages, for the password step or the signed-in page that follows. */
  filled?: Filled;
}

/** What a fill put where. */
interface Filled {
  /** Stored row. */
  id: string;
  /** The page's site. */
  origin: string;
  /** Whether it was the whole login or only the account name. */
  step: LoginStep;
}

/** The values a preload may report; anything else is a forgery. */
const STEPS: readonly unknown[] = ['username', 'password', null];

/** A new document starts over, but remembers the account the person just chose. */
const fresh = (tab: Tab, filled?: Filled): PageState => ({
  tab,
  token: randomUUID(),
  step: null,
  armed: false,
  blocked: false,
  dismissed: false,
  filled,
});

/**
 * A form is showing that the person has neither filled nor waved away. After a password nothing is left to fill:
 * "show password" makes its field plain text, which would otherwise read as a username step.
 */
const wanted = ({ step, dismissed, done }: PageState): boolean =>
  !!step && !dismissed && done !== step && done !== 'password';

/** The offer as the shell draws it. An account name just filled picks the account for the password step after it. */
function offerOf({ token, step, filled }: PageState, origin: string, rows: LoginLabel[]): SignInOffer {
  const preferred = step === 'password' && filled?.step === 'username' && rows.find((row) => row.id === filled.id)?.id;
  return { token, origin, rows, ...(preferred ? { preferred } : {}) };
}

/** Every window's offer, kept in step with its page, its control and its vault. */
export class SignInOffers {
  /** The windows, and the IPC their pages report on. */
  private readonly root: AppServices;
  /** Asked for labels only. */
  private readonly store: LoginStore;
  /** Dies with the page. */
  private readonly pages = new WeakMap<WebContents, PageState>();
  /** What each window last heard, so an unchanged offer is not announced again. */
  private readonly sent = new WeakMap<AppServices, string>();
  /** When each window's offer last appeared or changed. */
  private readonly shown = new WeakMap<AppServices, number>();

  /** One set of app-wide listeners, never one per tab. */
  constructor(root: AppServices, store: LoginStore) {
    this.root = root;
    this.store = store;
    root.electron.ipcMain.on(LOGIN_FILL.form, (event, step) => this.reported(event, step));
    root.windows?.tabEvents.subscribe(() => this.refreshAll());
    root.control.subscribe(() => this.refreshAll());
  }

  /** Follows a tab's documents. */
  watch(tab: Tab): void {
    const page = tab.view.webContents;
    this.pages.set(page, fresh(tab));
    page.on('did-navigate', () => {
      this.pages.set(page, fresh(tab, this.pages.get(page)?.filled));
      this.refreshTab(tab);
    });
    page.on('did-stop-loading', () => this.refreshTab(tab));
    page.on('before-input-event', (_event, input) => this.typed(page, input));
  }

  /** The person typed after a fill, perhaps because the saved password was refused: what they signed in with may be new. */
  private typed(page: WebContents, { type, key }: Pick<Input, 'type' | 'key'>): void {
    const state = this.pages.get(page);
    if (type === 'keyDown' && key.length === 1 && state?.filled?.step === 'password') state.filled = undefined;
  }

  /** A shell page that loads again has heard nothing yet. */
  shellLoaded(scope: AppServices): void {
    this.sent.delete(scope);
    this.refresh(scope);
  }

  /** Brings every window's offer up to date. */
  refreshAll(): void {
    this.root.windows?.each((scope) => this.refresh(scope));
  }

  /** Takes every offer down now, ahead of an account change. */
  clear(): void {
    this.root.windows?.each((scope) => this.publish(scope, null));
  }

  /** The page an offer is for, only while that same offer is still the one on show. */
  page(scope: AppServices, token: string): WebContents {
    if (this.current(scope)?.token !== token) throw new LoginError('stale');
    return selected(scope).contents;
  }

  /** The same, for a fill: a press too soon after the offer appeared was aimed at the page it moved. */
  settled(scope: AppServices, token: string): WebContents {
    const page = this.page(scope, token);
    if (Date.now() - (this.shown.get(scope) ?? Date.now()) < OFFER_SETTLE_MS) throw new LoginError('stale');
    return page;
  }

  /** Not now: until the page loads again. */
  skip(scope: AppServices, token: string): void {
    this.pages.get(this.page(scope, token))!.dismissed = true;
    this.refresh(scope);
  }

  /** A saved login was filled: its step is done, and the same account comes first on the next. */
  took(page: WebContents, id: string, step: LoginStep): void {
    const state = this.pages.get(page);
    if (!state) return;
    state.done = step;
    state.filled = { id, origin: site(page.getURL()) ?? '', step };
    this.refreshTab(state.tab);
  }

  /** Whether the sign-in that just finished used a saved login, so there is nothing new to save. Asked once. */
  knows(page: WebContents): boolean {
    const state = this.pages.get(page);
    const known = state?.filled?.step === 'password' && state.filled.origin === site(page.getURL());
    if (known) state.filled = undefined;
    return known;
  }

  /** Only the top frame of a page that was asked may report, and only a step. */
  private reported(event: IpcMainEvent, step: unknown): void {
    const state = this.pages.get(event.sender);
    if (!state?.armed || event.senderFrame !== event.sender.mainFrame || !STEPS.includes(step)) return;
    state.step = step as LoginStep | null;
    // The page after a fill asks for a password again: the saved one was refused, so whatever works is new.
    if (step === 'password' && !state.done && state.filled?.step === 'password') state.filled = undefined;
    this.refreshTab(state.tab);
  }

  /** The window holding this tab, if it still has one. */
  private refreshTab(tab: Tab): void {
    const scope = this.root.windows?.owner(tab.id);
    if (scope) this.refresh(scope);
  }

  /** One window's offer. */
  private refresh(scope: AppServices): void {
    this.publish(scope, this.current(scope));
  }

  /** The offer for the page in view. Its preload is asked to look for a form the first time a login matches. */
  private current(scope: AppServices): SignInOffer | null {
    const state = this.inView(scope);
    const origin = state && site(state.tab.view.webContents.getURL());
    const rows = origin ? this.matching(scope, state, origin) : [];
    if (!origin || !rows.length) return null;
    this.arm(state);
    return wanted(state) ? offerOf(state, origin, rows) : null;
  }

  /** The selected page, when a person may use personal logins on it. */
  private inView(scope: AppServices): PageState | undefined {
    if (!personal(scope)) return;
    try {
      return this.pages.get(selected(scope).contents);
    } catch {
      return; // A start page, a page still loading, or one automation has had: no offer.
    }
  }

  /** The accounts saved for this page. An unreadable vault offers nothing; the key menu says why. */
  private matching(scope: AppServices, state: PageState, origin: string): LoginLabel[] {
    if (state.blocked) return [];
    try {
      return relatedLogins(this.store.labels(vaultOwner(scope)), origin);
    } catch {
      state.blocked = true;
      return [];
    }
  }

  /** Once per document. */
  private arm(state: PageState): void {
    if (state.armed) return;
    state.armed = true;
    state.tab.view.webContents.mainFrame.send(LOGIN_FILL.watch);
  }

  /** The row under the toolbar comes and goes with the offer. */
  private publish(scope: AppServices, offer: SignInOffer | null): void {
    const next = offer ? JSON.stringify(offer) : '';
    if (next === (this.sent.get(scope) ?? '')) return;
    this.sent.set(scope, next);
    this.shown.set(scope, Date.now());
    scope.layout.offerRow = !!offer;
    scope.layout.syncAgentRow();
    scope.shell.send('sign-in-offer', offer);
  }
}
