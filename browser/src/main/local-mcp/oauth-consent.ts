/**
 * Asking the person whether an app on this computer may connect through the port's sign-in.
 *
 * Any local program can start a sign-in, and connecting hands it a browser that is signed in as
 * this person, so the answer is a dialog of the app's own window, which no agent tool can answer,
 * with Cancel as its default. The app's name is its own claim: it is shown in quotes, cut short,
 * and said to be unchecked. One dialog at a time, and none for a while after an answer, so a
 * program asking in a loop cannot stack dialogs or wait for a misclick.
 */
import type { MessageBoxOptions, MessageBoxReturnValue } from 'electron';
import { CONNECT_LINK_CANCEL_QUIET_MS, CONNECT_LINK_COOLDOWN_MS, OAUTH_NAME_MAX } from './constants.ts';

/** The button a person clicks to connect; Cancel is first, so Return and Escape both cancel. */
const CONNECT_CHOICE = 1;

/** What the consent needs from the app, so it can be run without one. */
export interface ConsentDeps {
  /** Shows a dialog on the app's own window. */
  ask(options: MessageBoxOptions): Promise<MessageBoxReturnValue>;
  /** Brings the window forward, so the dialog is in front of the browser tab that asked. */
  show(): void;
}

/** How a request ended: the person's answer, or `busy` when they were not asked. */
export type ConsentAnswer = 'granted' | 'denied' | 'busy';

/** Everything but letters, digits, spaces and `.-_`: no quote of any script, control or bidi override may leave the name's quotes. */
const UNSAFE_IN_NAME = /[^\p{L}\p{N} ._-]/gu;

/** An app's self-declared name as the dialog may show it. */
export const shownName = (raw: string): string => raw.replace(UNSAFE_IN_NAME, '').trim().slice(0, OAUTH_NAME_MAX);

/** Who is asking, in words that never read as Oya's own statement. */
const asker = (name: string): string =>
  name
    ? `An app on this computer that calls itself "${name}" is asking to connect. Oya cannot check that name.`
    : 'An app on this computer is asking to connect. It did not give a name.';

/** The consent dialog: what connecting grants, with Cancel the default so only a deliberate click connects. */
const consent = (name: string): MessageBoxOptions => ({
  type: 'question',
  message: 'Connect an app to Oya Browser?',
  detail: `${asker(name)} It will work in its own tab of this browser, which is signed in as you. You can take control at any time.`,
  buttons: ['Cancel', 'Connect'],
  ...{ defaultId: 0, cancelId: 0, noLink: true },
});

/** Asks, one request at a time. */
export class OAuthConsent {
  /** Whether a dialog is in front of the person now. */
  private busy = false;
  /** Until when further requests are not shown. */
  private quietUntil = 0;
  /** The app, as the consent sees it. */
  private readonly deps: ConsentDeps;

  /** `deps` is the app's dialog and window. */
  constructor(deps: ConsentDeps) {
    this.deps = deps;
  }

  /** Asks whether the app calling itself `name` may connect. Quiet longer after a no. */
  async request(name: string): Promise<ConsentAnswer> {
    if (this.busy || Date.now() < this.quietUntil) return 'busy';
    this.busy = true;
    try {
      return (await this.granted(name)) ? 'granted' : 'denied';
    } finally {
      this.busy = false;
    }
  }

  /** Shows the dialog in front, and starts the quiet period from the person's answer. */
  private async granted(name: string): Promise<boolean> {
    this.deps.show();
    const granted = (await this.deps.ask(consent(shownName(name)))).response === CONNECT_CHOICE;
    this.quietUntil = Date.now() + (granted ? CONNECT_LINK_COOLDOWN_MS : CONNECT_LINK_CANCEL_QUIET_MS);
    return granted;
  }
}
