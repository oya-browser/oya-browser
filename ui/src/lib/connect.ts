/**
 * An app's request to connect (claude.ai signing in to Oya over OAuth),
 * remembered across sign-in. The request id arrives in the /connect link; if
 * nobody is signed in yet it waits here while they sign in, and every sign-in in
 * that tab then lands back on /connect instead of the dashboard. An emailed
 * sign-in link opens another tab, so a copy waits where that tab can find it. The
 * project last connected is kept too, so the next connection starts on it.
 */
import { CONNECT_REQUEST_TTL_MS } from './constants';

/** Where the pending request waits: sessionStorage, so it dies with the tab. */
const PENDING_CONNECT = 'oya_pending_connect';
/** Where the copy for an emailed link's tab waits: localStorage, with the time it stops counting. */
const SHARED_CONNECT = 'oya_shared_connect';

/** Remembers a request to answer once someone is signed in, in this tab or in the one an emailed link opens. A tab shares its request once: a session renewal must not put it over a newer tab's. */
export function rememberConnect(id: string) {
  try {
    if (pendingConnect() === id) return;
    sessionStorage.setItem(PENDING_CONNECT, id);
    localStorage.setItem(SHARED_CONNECT, JSON.stringify({ id, expiresAt: Date.now() + CONNECT_REQUEST_TTL_MS }));
  } catch {
    // Storage refused: the request still works if they are already signed in.
  }
}

/** The request waiting to be answered, or ''. */
export function pendingConnect(): string {
  try {
    return sessionStorage.getItem(PENDING_CONNECT) || '';
  } catch {
    return '';
  }
}

/**
 * The request last opened in any tab of this browser, or '' once it is too old to answer. Only an
 * emailed sign-in link may use it: any other sign-in would land on a request its tab never opened.
 */
export function sharedConnect(): string {
  try {
    const { id, expiresAt } = JSON.parse(localStorage.getItem(SHARED_CONNECT) || '{}');
    if (typeof id === 'string' && expiresAt > Date.now()) return id;
    localStorage.removeItem(SHARED_CONNECT);
  } catch {
    // Unreadable: the person starts again from the app.
  }
  return '';
}

/** Forgets the pending request, once answered; a newer one shared by another tab stays. */
export function forgetConnect() {
  try {
    if (sharedConnect() === pendingConnect()) localStorage.removeItem(SHARED_CONNECT);
    sessionStorage.removeItem(PENDING_CONNECT);
  } catch {
    // Nothing stored to forget.
  }
}

/** Where the last project an app was connected to is kept: a convenience for this browser only. */
const LAST_PROJECT = 'oya_connect_project';

/** Remembers the project just connected, so the next connection starts on it. */
export function rememberProject(id: string) {
  try {
    localStorage.setItem(LAST_PROJECT, id);
  } catch {
    // Storage refused: the next connection starts on the first project instead.
  }
}

/** The project last connected from this browser, or ''. */
export function lastProject(): string {
  try {
    return localStorage.getItem(LAST_PROJECT) || '';
  } catch {
    return '';
  }
}
