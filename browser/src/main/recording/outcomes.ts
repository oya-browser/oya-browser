/**
 * What a recording checks as well as does. When a person's action takes a tab
 * to another page, the recording gets a step that checks a replay got there
 * too. Without it a replay that typed a wrong password "passed" on the login
 * page, because every click still found its button.
 */
import { normalizeStep, VOLATILE_PARAMS } from '../../workflow/index.ts';
import { WEB_URL } from '../tabs/constants.ts';
import { BotChecks, botCheckNote } from './bot-checks.ts';
import { BOT_CHECK_STEP, PAGE_CHECK_SETTLE_MS } from './constants.ts';
import type { Recorder } from './recorder.ts';
import type { RecordedStep, RecordingTab } from './types.ts';

/** Actions a person takes on a page that can send it somewhere else. Typing is left out: search boxes rewrite the address as you type. */
const PAGE_INPUT = new Set(['click', 'double_click', 'press_key', 'select_option', 'upload_file']);

/** Steps after which the page a move lands on is checked: a person's actions, and Back and Forward. */
const CHECKED_AFTER = new Set([...PAGE_INPUT, 'go_back', 'go_forward']);

/** Steps that already say which page the tab is on. */
const ADDRESSED = new Set(['navigate', 'assert_page', 'assert_url']);

/**
 * A parameter value that names one record (a job id, a row) or signs one visit
 * (Amazon's `ds=v1:…`): an opaque run of 24 or more characters with no spaces.
 * A replay's results need not share it.
 */
const ID_LIKE = /^\d{5,}$|^[a-f0-9-]{16,}$|^[\w+/=:.-]{24,}$/i;

/** A move worth checking: where the tab went, the query parameters it changed, and when. */
interface Move {
  /** The address the tab moved to. */
  url: string;
  /** The query parameters the move changed that a replay must change too. */
  params: string[];
  /** When the move happened, in epoch milliseconds. */
  t: number;
  /** The address it moved from. */
  from: string;
}

/**
 * The part of an address a page check compares, the same rule as the
 * generated `assert_page`: origin and path without Amazon's `/ref=` segment,
 * and a `#/route` fragment.
 */
export function pageOf(url: string): string {
  try {
    const u = new URL(url);
    return u.origin + u.pathname.replace(/\/ref=[^/]*/g, '') + (u.hash.startsWith('#/') ? u.hash : '');
  } catch {
    return String(url);
  }
}

/**
 * The query parameters a move changed that a replay must change the same way:
 * a filter, a sort, a search. Per-visit tokens and record ids are left out.
 */
function changedParams(before: string, after: string): string[] {
  try {
    const [a, b] = [new URL(before).searchParams, new URL(after).searchParams];
    const names = new Set([...a.keys(), ...b.keys()]);
    const counts = (k: string) => !VOLATILE_PARAMS.test(k) && !ID_LIKE.test(b.get(k) || a.get(k) || '');
    return [...names].filter((k) => a.get(k) !== b.get(k) && counts(k));
  } catch {
    return [];
  }
}

/** The index of the tab's last step recorded no later than `t`, or -1. What led to a bot check also led to the page behind it. */
function lastIndexBefore(steps: RecordedStep[], tab: string, t: number): number {
  return steps.findLastIndex((s) => s.tab === tab && s.action !== BOT_CHECK_STEP && (s.t ?? 0) <= t);
}

/** The page a tab's steps last said it was on, or undefined. */
function lastAddressed(steps: RecordedStep[], tab: string): string | undefined {
  const step = steps.findLast((s) => s.tab === tab && s.enabled !== false && ADDRESSED.has(s.action));
  return step && (step.url || step.expected);
}

/** A page check for `url` in `tab`, recorded at `t`, naming the query parameters it holds to. */
const pageCheck = (url: string, tab: string, t: number, params: string[] = []): RecordedStep =>
  normalizeStep({
    action: 'assert_page',
    expected: url,
    tab,
    t,
    ...(params.length ? { params: params.join(',') } : {}),
  }) as RecordedStep;

/** A check a redirect moved on from: where the page settled, holding to every parameter either move set. */
function settle(check: RecordedStep, move: Move): void {
  const params = new Set([...String(check.params || '').split(','), ...move.params].filter(Boolean));
  Object.assign(check, { expected: move.url, params: [...params].join(',') || undefined });
  if (!check.params) delete check.params;
}

/** A move from `previous` to `url` worth checking: another page, or a filter or sort on this one; else null. */
function moveOf(previous: string | undefined, url: string): Move | null {
  if (!previous) return null;
  // Parameters are held to only on the same page (a filter, a sort): a new page's query is often per-visit context.
  const samePage = pageOf(previous) === pageOf(url);
  const params = samePage ? changedParams(previous, url) : [];
  if (samePage && !params.length) return null;
  return { url, params, t: Date.now(), from: previous };
}

/** The active tab's address and recorded name. */
interface ActivePage {
  /** Its address, when its view can say. */
  url?: string;
  /** Its recorded name. */
  tab: string;
}

/** A recording's page checks: where each tab is, the check after each move, and the one it ends on. */
export class PageChecks {
  /** The recording the checks go into. */
  private readonly recorder: Recorder;
  /** Tab id → the page it is on now, to see a person's action move it. */
  private pageUrls = new Map<number, string>();
  /** The bot checks met, and what was done on them. */
  readonly botChecks = new BotChecks();

  /** `recorder` is the recording the checks are added to. */
  constructor(recorder: Recorder) {
    this.recorder = recorder;
  }

  /**
   * A tab's main frame moved to `url`. The check waits a moment, because the
   * step that caused the move can arrive from the page just after the move does.
   */
  pageReached(tabId: number, url: string): void {
    if (!this.recorder.recording || !WEB_URL.test(url || '')) return;
    this.botChecks.arrive(tabId);
    const move = moveOf(this.pageUrls.get(tabId), url);
    this.pageUrls.set(tabId, url);
    if (!move) return;
    setTimeout(() => this.settled(tabId, move), PAGE_CHECK_SETTLE_MS);
  }

  /** A move has settled: a page is checked, a bot check only noted. */
  private settled(tabId: number, move: Move): void {
    if (!this.recorder.recording) return;
    const tab = this.recorder.names.recordingTab(tabId);
    const host = this.botCheckIn(tabId);
    if (!host) return this.checkPage(tab, move);
    // The page behind the check is then reached from where the person was, not from the check.
    if (this.noteBotCheck(host, tab, move.t)) this.pageUrls.set(tabId, move.from);
    this.recorder.emitRecording();
  }

  /** The host showing a bot check in the tab, or undefined. */
  botCheckIn(tabId: number | null | undefined): string | undefined {
    const view = this.recorder.deps.tabs.list.find((t: RecordingTab) => t.id === tabId)?.view;
    return tabId != null && view ? this.botChecks.showing(tabId, view.webContents) : undefined;
  }

  /** The steps a page delivered, without what was done on a bot check: a replay meets another one, or none. */
  offBotCheck(tabId: number, view: RecordingTab['view'], steps: RecordedStep[]): RecordedStep[] {
    this.botChecks.showing(tabId, view.webContents);
    return steps.filter((step) => !this.botChecks.covers(tabId, step.t || Date.now()));
  }

  /**
   * Where a tab's first steps happened. Its channel can be made while it is still about:blank, or on a bot check;
   * they then happened on the page it is showing now.
   */
  startOf(tab: string, startingUrl: string, view: RecordingTab['view']): string {
    const first = this.recorder.recordedSteps.find((step) => step.tab === tab);
    if (WEB_URL.test(startingUrl || '') && first?.action !== BOT_CHECK_STEP) return startingUrl;
    return view.webContents?.getURL?.() || '';
  }

  /** Notes a bot check once however often it reloads; whether this is the first time. */
  noteBotCheck(host: string, tab: string, t: number): boolean {
    if (this.recorder.recordedSteps.findLast((s) => s.tab === tab)?.action === BOT_CHECK_STEP) return false;
    this.recorder.pushRecordedStep(botCheckNote(host, tab, t));
    return true;
  }

  /**
   * Adds the check after the step that caused the move. A second move with
   * nothing in between (a redirect the page made itself) updates the check to
   * where the page settled, because a replay passes through the first one too
   * fast to catch it.
   */
  private checkPage(tab: string, move: Move): void {
    const steps = this.recorder.recordedSteps;
    let i = lastIndexBefore(steps, tab, move.t);
    const last = steps[i];
    while (steps[i + 1]?.action === BOT_CHECK_STEP) i++;
    if (last?.action === 'assert_page' && last.t) settle(last, move);
    else if (CHECKED_AFTER.has(last?.action)) steps.splice(i + 1, 0, pageCheck(move.url, tab, move.t, move.params));
    else return;
    this.recorder.emitRecording();
  }

  /** Where every tab is as recording starts, so the first move in each is seen as one. */
  rememberPages(): void {
    this.pageUrls = new Map();
    this.botChecks.clear();
    for (const tab of this.recorder.deps.tabs.list as RecordingTab[]) {
      try {
        this.pageUrls.set(tab.id, tab.view.webContents.getURL());
      } catch {}
    }
  }

  /** The active tab's address and recorded name. */
  private activePage(): ActivePage {
    const tabId = this.recorder.deps.tabs.activeTabId;
    const view = this.recorder.deps.tabs.list.find((t: RecordingTab) => t.id === tabId)?.view;
    return { url: view?.webContents?.getURL?.(), tab: this.recorder.names.recordingTab(tabId) };
  }

  /**
   * On stop, a check that the replay ends on the page the recording ended on,
   * unless the steps already say it is there. A tab whose steps never said where
   * it was gets none: its replay has no known start to end up away from.
   */
  finalPageCheck(): void {
    const { url, tab } = this.activePage();
    if (this.botCheckIn(this.recorder.deps.tabs.activeTabId)) return;
    const steps: RecordedStep[] = this.recorder.recordedSteps;
    if (!WEB_URL.test(url || '') || !steps.some((s) => s.tab === tab && PAGE_INPUT.has(s.action))) return;
    const known = lastAddressed(steps, tab);
    if (!known || !url || pageOf(known) === pageOf(url)) return;
    steps.push(pageCheck(url, tab, Date.now()));
  }
}
