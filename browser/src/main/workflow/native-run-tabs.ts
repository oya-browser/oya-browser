/** The tabs one test run opened, by recorded name: nothing else in the app is ever read or driven. */
import type { Step } from '../../workflow/index.ts';
import type { DriverTab } from '../actions/driver.ts';
import { withinTime } from '../../shared/within-time.ts';
import type { NativeValidationDeps } from './native-validation.ts';
import { StepError } from './step-error.ts';
import { VALIDATION } from './constants.ts';
/** What opening, finding and retiring a run's tabs takes. */
type Deps = Pick<NativeValidationDeps, 'tabs' | 'createTab' | 'closeTab' | 'leftOpen' | 'draft'>;
/** Exact tab objects: a tab that takes over an id later is not the run's. */
export class RunTabs {
  /** The tab manager's side. */ private readonly deps: Deps;
  /** Recorded name → the tab standing in for it. */ private readonly named = new Map<string, DriverTab>();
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
  /** Retires the previous run's tabs and opens a protected one for each recorded name; `check` throws once stopped. */
  async prepare(check: () => void): Promise<void> {
    for (const id of this.deps.leftOpen || []) this.deps.closeTab(id);
    this.deps.leftOpen?.clear();
    // Timed pauses never need a tab of their own.
    const steps = this.deps.draft.steps.filter((step) => step.enabled && step.action !== 'pause');
    for (const name of new Set(steps.map((step) => step.tab))) {
      check();
      await this.open(name);
    }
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
