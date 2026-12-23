/** Trusted shell contracts. The stored password is deliberately absent from every shell reply. */
export interface LoginLabel {
  /** Opaque id distinguishes multiple accounts on a site. */
  id: string;
  /** Canonical HTTPS origin, including non-default ports. */
  origin: string;
  /** User-entered account label. */
  username: string;
}

/** An existing login can retain its secret only when its origin stays unchanged. */
export interface LoginEdit extends Omit<LoginLabel, 'id'> {
  /** Missing for a newly created account. */
  id?: string;
  /** Sent once from a masked shell form. Blank means unchanged for an edit. */
  password: string;
}

/** Operations use an expiring, window-local selection so stale forms cannot silently change profiles. */
export type LoginCommand =
  | { /** Management or the current site's picker. */ op: 'manage' | 'pick' }
  | { /** Choose a passwords file, for this device and the connected server. */ op: 'import' }
  | {
      /** Fill the account a sign-in offer named. */ op: 'sign-in';
      /** The offer's own identity. */ token: string;
      /** Stored row. */ id: string;
    }
  | { /** Put a sign-in offer away until the page loads again. */ op: 'skip'; /** The offer. */ token: string }
  | { /** Discard the displayed list. */ op: 'dismiss'; /** Selection identity. */ ticket: string }
  | {
      /** Only a deliberate choice can fill a page or delete an account. */ op: 'fill' | 'remove';
      /** Scope. */ ticket: string;
      /** Stored row. */ id: string;
    }
  | {
      /** User-confirmed replacement or creation. */ op: 'save';
      /** Scope. */ ticket: string;
      /** One-use input. */ entry: LoginEdit;
    };

/** Only fixed error codes leave main. Native exceptions can contain paths or private input. */
export type LoginFailure =
  | 'unavailable'
  | 'locked'
  | 'invalid'
  | 'duplicate'
  | 'stale'
  | 'target'
  | 'reload'
  | 'storage'
  | 'limit'
  | 'columns'
  | 'too-large'
  | 'unreadable'
  | 'capacity';

/** Why rows of an import were left out, counted so the person can judge the file without seeing its contents. */
export interface ImportSkips {
  /** No usable web address, such as an app login. */
  address: number;
  /** No account name to fill. */
  username: number;
  /** No password, or one too long to be one. */
  password: number;
}

/** Counts only: an import reply never repeats a login. */
export interface ImportSummary {
  /** Logins this device did not have. */
  added: number;
  /** Logins whose password changed. */
  updated: number;
  /** Logins already saved as they are. */
  unchanged: number;
  /** Rows left out. */
  skipped: ImportSkips;
  /** What reached the server for agents: its count of sites, or why it is not known. Absent with nothing to send. */
  agents?: { /** One login is kept per website. */ sites: number } | 'offline' | 'unconfirmed';
}

/** Saved accounts for the sign-in form in view. Labels only; the password stays in main until Fill. */
export interface SignInOffer {
  /** This document's offer. A navigation retires it. */
  token: string;
  /** The page's own origin, to compare with where a login was saved. */
  origin: string;
  /** Matching accounts, the exact address first. */
  rows: LoginLabel[];
  /** The account just filled on this site's username step. */
  preferred?: string;
}

/** Which part of a sign-in the page is showing. */
export type LoginStep = 'username' | 'password';

/** Sign-in routes: where an account box alone can be told from a newsletter's. */
export const SIGNIN_ROUTE = /\/(?:login|log-in|signin|sign-in|sign_in|log_in)(?:\/|$)/i;
/** Host labels that mean sign-in. `account.` and `id.` do not: signed-in settings live there too. */
export const SIGNIN_HOSTS: readonly string[] = ['login', 'signin', 'auth', 'sso'];

/** A list expires when the account, document or security context changes. */
export interface LoginList {
  /** Opaque right to operate on this view. */
  ticket: string;
  /** Present only for an exact-origin picker. */
  origin?: string;
  /** No password fields or encrypted data. */
  rows: LoginLabel[];
}

/** Management calls return a refreshed list. Successful fill and dismissal have no payload. */
export type LoginReply =
  | LoginList
  | {
      /** Stable failure reason. */ error: LoginFailure;
      /** Logins a refused import would have made. */ total?: number;
    }
  | { /** Operation finished. */ done: true }
  | { /** An import's counts, or null when the person cancelled. */ imported: ImportSummary | null };

/** The isolated preload receives a one-use offer. Nothing is installed on the website's window. */
export const LOGIN_FILL = {
  request: 'personal-login:prepare',
  claim: 'personal-login:claim',
  finished: 'personal-login:finished',
  watch: 'personal-login:watch',
  form: 'personal-login:form',
} as const;

/** An offer moves the page down as it appears. A click already on its way to the page must not land on Fill. */
export const OFFER_SETTLE_MS = 500;
