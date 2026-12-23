/** The tabs one test run opened, by recorded name: nothing else in the app is ever read or driven. */
import type { Step } from '../../workflow/index.ts';
import type { DriverTab } from '../actions/driver.ts';
import { withinTime } from '../../shared/within-time.ts';
import type { NativeValidationDeps } from './native-validation.ts';
import { StepError } from './step-error.ts';
import { VALIDATION } from './constants.ts';
/** What opening, finding and retiring a run's tabs takes. */
type Deps = Pick<NativeValidationDeps, 'tabs' | 'createTab' | 'closeTab' | 'showTab' | 'leftOpen' | 'draft'>;
/** Exact tab objects: a tab that takes over an id later is not the run's. */
export class RunTabs {
  /** The tab manager's side. */ private readonly deps: Deps;
  /** Recorded name → the tab standing in for it. */ private readonly named = new Map<string, DriverTab>();
  /** The step whose tab was last put in view. */ private shown?: Step;
  /** `deps` opens, lists and closes the application's tabs. */
  constructor(deps: Deps) {
    this.deps = deps;
  }
  /** Every tab of the run. */
  all(): DriverTab[] {
    return [...this.named.values()];
  }
  /** The step's tab, while it is still the one this run opened. */
  of(step: Step): DriverTab {
    const tab = this.named.get(step.tab);
    if (!tab || !this.deps.tabs().includes(tab) || (tab.view.webContents?.isDestroyed() ?? true))
      throw new StepError('its tab is closed.', true);
    return tab;
  }
  /**
   * The step's tab, put in view the first time the step asks: on Linux a hidden page never paints, and input waits
   * for it to. Only once a step, so a person who looks at another tab is not pulled back on every retry.
   */
  show(step: Step): DriverTab {
    const tab = this.of(step);
    if (this.shown !== step) this.deps.showTab(tab.id);
    this.shown = step;
    return tab;
  }
  /** A tab the person is asked about, put in view so they can answer in it. */
  present(tab: DriverTab): void {
    this.deps.showTab(tab.id);
  }
  /** The person had the browser and may have left another tab in view: the step shows its own again. */
  resumed(): void {
    this.shown = undefined;
  }
  /** Retires the previous run's tabs and opens a protected one for each recorded name; `check` throws once stopped. */
  async prepare(check: () => void): Promise<void> {
    for (const id of this.deps.leftOpen || []) if (!this.pinned(id)) this.deps.closeTab(id);
    this.deps.leftOpen?.clear();
    // Timed pauses never need a tab of their own.
    const steps = this.deps.draft.steps.filter((step) => step.enabled && step.action !== 'pause');
    for (const name of new Set(steps.map((step) => step.tab))) {
      check();
      await this.open(name);
    }
  }
  /** A tab the person pinned is theirs now. */
  private pinned(id: number): boolean {
    return !!this.deps.tabs().find((tab) => tab.id === id)?.pinned;
  }
  /**
   * Once the run ends, the tabs its pages opened, and theirs, go with its own at the next Test: each Test left one more
   * behind. Not looked for at that next Test, which would also find what the person opened from a result meanwhile.
   */
  collect(): void {
    const left = this.deps.leftOpen;
    if (!left || !this.named.size) return;
    const opened = (): DriverTab[] => this.deps.tabs().filter((t) => left.has(t.openerId!) && !left.has(t.id));
    for (let found = opened(); found.length; found = opened()) for (const tab of found) left.add(tab.id);
  }
  /** Never drive a partially initialized tab; plain about:blank (stock Electron rejects `about:blank#name`). */
  private async open(name: string): Promise<void> {
    const id = this.deps.createTab('about:blank');
    const tab = this.deps.tabs().find((t) => t.id === id);
    if (!tab) throw new Error('Validation tab is unavailable');
    this.named.set(name, tab);
    this.deps.leftOpen?.add(id);
    await withinTime(Promise.resolve(tab.ready), VALIDATION.TAB_OPEN_MS, 'Native validation tab did not open');
  }
}
