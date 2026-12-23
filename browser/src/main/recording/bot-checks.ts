/**
 * Bot checks met while recording. The person answers one and carries on; the recording keeps a turned-off note
 * where it happened and nothing done on it, because a replay meets another check, or none.
 */
import type { WebContents } from 'electron';
import { botCheck } from '../tabs/bot-check.ts';
import { BOT_CHECK_STEP } from './constants.ts';
import type { RecordedStep } from './types.ts';

/** When a tab showed a check, in epoch milliseconds. */
interface Shown {
  /** From when. */
  from: number;
  /** Until when; Infinity while it still shows. */
  until: number;
}

/** The note a recording keeps where `host` showed its check. */
export const botCheckNote = (host: string, tab: string | undefined, t: number): RecordedStep => ({
  action: BOT_CHECK_STEP,
  tab,
  t,
  captureIssue:
    `${host} showed a bot check here. Nothing on that page was recorded. ` +
    'If it appears in a run, the run pauses for you.',
});

/** Which tabs show a check, and when they did: a page's last steps can arrive after the tab has left it. */
export class BotChecks {
  /** Tab id → when its page arrived. */
  private readonly arrived = new Map<number, number>();
  /** Tab id → its latest check. */
  private readonly shown = new Map<number, Shown>();

  /** Forgets every tab, for a new recording. */
  clear(): void {
    this.arrived.clear();
    this.shown.clear();
  }

  /** The tab went to another page now. */
  arrive(tabId: number): void {
    const now = Date.now();
    const shown = this.shown.get(tabId);
    if (shown?.until === Infinity) shown.until = now;
    this.arrived.set(tabId, now);
  }

  /** The host showing a check in the tab right now, or undefined. */
  showing(tabId: number, contents: WebContents | undefined): string | undefined {
    const host = botCheck(contents);
    const arrived = this.arrived.get(tabId) ?? 0;
    const before = this.shown.get(tabId);
    // A check that reloads itself is still the same check.
    const from = before && before.until >= arrived ? before.from : arrived;
    if (host) this.shown.set(tabId, { from, until: Infinity });
    // The page turned into an ordinary one without a navigation, or its old title was read a moment too long.
    else if (before?.until === Infinity) before.until = Date.now();
    return host;
  }

  /** Whether something done at `t` in the tab was done on a check. */
  covers(tabId: number, t: number): boolean {
    const shown = this.shown.get(tabId);
    return !!shown && t >= shown.from && t <= shown.until;
  }
}
