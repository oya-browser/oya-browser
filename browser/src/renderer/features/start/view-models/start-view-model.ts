/**
 * The Oya start page: where a new tab opens. It shows while the active tab
 * is on the start page (the main process reports it in the tab list), and a
 * task typed there goes to the agent through Ask, which already handles
 * sign-in, the model key and every answer, so the start page never
 * duplicates any of it.
 */
import { ViewModel } from '../../../core/view-model.ts';
import type { OyaBrowser } from '../../../core/bridge.ts';
import type { Payload } from '../../../../shared/ipc.ts';
import { ALL, CHIPS, EXAMPLES, SHOWCASE, TEXT } from '../model/constants.ts';
import type { ShellViewModel } from '../../../app/shell-view-model.ts';

/** Where the start page hands a task: Ask (wired by the root to the Ask feature's ViewModel). */
export interface StartAsker {
  /** Opens the panel on Ask and sends `text`. */
  ask(text: string): unknown;
  /** Ask is already waiting on an answer, so a new task would be dropped. */
  busy(): boolean;
  /** Tells `changed` whenever the conversation that is busy now moves, so the busy line goes when it is free; answers the unsubscribe. */
  onChange(changed: () => void): () => void;
  /** Opens the Assistant on its model card, where a person adds their own key. */
  addKey?(): void;
  /** Starts the Oya sign-in. */
  signIn?(): void;
}

/** A chip over the examples. */
export type Category = (typeof CHIPS)[number]['id'];

/** The examples under a chip, in the list's order; every one under All. */
export const examplesIn = (category: Category) =>
  EXAMPLES.filter((example) => category === ALL || example.category === category);

/** What the start page shows. */
export interface StartState {
  /** The active tab is on the start page. */
  home: boolean;
  /** Counts arrivals on the start page; the view replays the arrival and focuses the task box on each. */
  arrivals: number;
  /** The last task was refused because Ask was busy; the page says so, where it used to drop the click silently. */
  busy: boolean;
  /** What the page says about an example the server starts: that it is starting, or why it did not. */
  notice: string;
  /** What the example stopped for, which the page offers beside the reason: the person's own key (the day's free minutes are used), or signing in. */
  need: StartNeed;
  /** The chip chosen over the examples; each arrival starts on All again. */
  category: Category;
}

/** What a stopped example needs from the person; nothing when it needs nothing. */
export type StartNeed = '' | 'key' | 'signIn';

/** The shell as the start page uses it: told when the page is up, and watched for the sign-in arriving. */
type StartShell = Pick<ShellViewModel, 'setOnHome' | 'subscribe' | 'state'>;

/** What the start page uses. */
export interface StartDeps {
  /** The tab list. */
  bridge: Pick<OyaBrowser, 'onTabsUpdated' | 'playbooks'>;
  /** Told whether the start page is up (body.on-home follows it). */
  shell: StartShell;
  /** Where tasks go. */
  asker: StartAsker;
}

/** The tab the person is looking at is on the start page, also when a popup has taken selection in front of it. */
const onHome = (tab: Parameters<Parameters<OyaBrowser['onTabsUpdated']>[0]>[0][number]): boolean =>
  Boolean((tab.active || tab.shownBehindPopup) && tab.home && !tab.collection);

/** The refusal that means the day's free minutes on Oya's model are used, as a run or a refused start carries it. */
const FREE_MINUTES_CODE = 'free_minutes_used';
/** The refusal a browser that never signed in gets (src/main/ipc/playbooks.ts). */
const SIGNED_OUT_CODE = 'signed_out';
/** What an example stopped for, from the refusal or the failed run. */
const needOf = (answer: Payload | null): StartNeed => {
  if (answer?.code === SIGNED_OUT_CODE) return 'signIn';
  return [answer?.code, answer?.errorCode].includes(FREE_MINUTES_CODE) ? 'key' : '';
};

/** What the page says about a started example, from the run the server reports (nothing yet reads as still running). */
const outcome = (run: Payload | null): string => {
  if (run?.status === 'failed') return String(run.error || TEXT.failed);
  return run?.status === 'succeeded' ? TEXT.finished : TEXT.running;
};

/** The start page. */
export class StartViewModel extends ViewModel<StartState> {
  /** The main process, which starts the examples the server builds. */
  private readonly bridge: Pick<OyaBrowser, 'playbooks'>;
  /** Where tasks go. */
  private readonly asker: StartAsker;
  /** Stops watching the busy conversation; set only while the busy line is up. */
  private unwatch?: () => void;
  /** The started example the page is following; a newer one, or the page going away, ends the older watch. */
  private watching?: string;
  /** Told whether the start page is up. */
  private readonly shell: StartShell;
  /** Starts the example a signed-out person asked for; run once they are signed in. */
  private pending?: () => unknown;

  /** Keep Home visible when a popup takes selection without replacing the page in the shell. */
  constructor(deps: StartDeps) {
    super({ home: false, arrivals: 0, busy: false, notice: '', need: '', category: ALL });
    this.bridge = deps.bridge;
    this.asker = deps.asker;
    this.shell = deps.shell;
    this.own(() => this.unwatch?.());
    this.own(() => (this.watching = undefined));
    this.own(deps.shell.subscribe(() => this.signedIn()));
    this.own(deps.bridge.onTabsUpdated((tabs) => this.follow(tabs.some(onHome))));
  }

  /** Ask's state moved: once it is free, the busy line would be a lie. */
  private freed(): void {
    if (this.asker.busy()) return;
    this.unwatch?.();
    this.unwatch = undefined;
    this.set({ busy: false });
  }

  /** "Add your own key" under a stopped example: the Assistant opens on its model card. */
  addKey(): void {
    this.asker.addKey?.();
  }

  /** "Continue with Oya" under an example a signed-out person asked for: the sign-in opens, and the example waits for it. */
  signIn(): void {
    this.asker.signIn?.();
  }

  /** The connection moved: once signed in, the example that was asked for starts, so the person does not click twice. */
  private signedIn(): void {
    const start = this.pending;
    if (!start || !this.shell.state.connected || !this.state.home) return;
    this.pending = undefined;
    void start();
  }

  /** Shows the examples under one chip. */
  choose(category: Category): void {
    this.pending = undefined;
    this.set({ category, notice: '', need: '' });
  }

  /** Hands a task to the agent; answers whether it went (so the box clears), not for an empty one or while Ask is busy. */
  ask(text: string): boolean {
    const task = text.trim();
    if (!task) return false;
    const busy = this.asker.busy();
    if (!busy) void this.asker.ask(task);
    else this.unwatch ??= this.asker.onChange(() => this.freed());
    this.set({ busy, notice: '', need: '' });
    return !busy;
  }

  /** Starts a web example: asked as if typed, except that a signed-out person gets the same sign-in offer every example gives. */
  async example(task: string): Promise<void> {
    const answer = await this.bridge.playbooks({ action: 'ready' }).catch(() => null);
    if (needOf(answer) !== 'signIn') return void this.ask(task);
    this.set({ busy: false, notice: String(answer?.error), need: 'signIn' });
    this.pending = () => this.ask(task);
  }

  /** Starts an example only the server can build (a training portal with its fictional case); the page says why if it did not start. */
  async showcase(example: string): Promise<void> {
    this.set({ busy: false, notice: TEXT.starting, need: '' });
    const failed = (error: Error): Payload => ({ error: error.message });
    const answer = await this.bridge.playbooks({ action: 'showcase', example }).catch(failed);
    this.set({ notice: answer?.error ? String(answer.error) : '', need: needOf(answer) });
    // A refusal keeps its reason on the page: an older example's watch would write over it at its next poll.
    this.pending = this.state.need === 'signIn' ? () => this.showcase(example) : undefined;
    if (answer?.error) this.watching = undefined;
    else if (answer?.id) void this.watch(String(answer.id));
  }

  /** Follows a started example to its end, so the page says how it went, where it used to say nothing. */
  private async watch(id: string): Promise<void> {
    this.watching = id;
    for (let poll = 0; poll < SHOWCASE.polls && this.watching === id; poll++) {
      await new Promise((resolve) => setTimeout(resolve, SHOWCASE.pollMs));
      const run = await this.bridge.playbooks({ action: 'status', id }).catch(() => null);
      if (this.watching !== id) return;
      this.set({ notice: outcome(run), need: needOf(run) });
      if (this.state.notice !== TEXT.running) return;
    }
  }

  /** The start page shows exactly while the active tab is on it; each arrival plays again. */
  private follow(home: boolean): void {
    if (home === this.state.home) return;
    // The offer goes with the page it was made on: an example never starts later, unasked, on another visit.
    this.pending = undefined;
    this.shell.setOnHome(home);
    const cleared = { busy: false, notice: '', need: '', category: ALL } as const;
    const fresh = { arrivals: this.state.arrivals + 1, ...cleared };
    this.set(home ? { home, ...fresh } : { home });
  }
}
