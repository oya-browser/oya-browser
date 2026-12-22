/**
 * The way back from a page the shell draws (the workflows page) to a web
 * page. Recording and picking an element need a web page in view, and those
 * pages have none behind them: this remembers the web tab the person was on
 * last, and returns to it with the panel on Record.
 */
import type { OyaBrowser } from '../core/bridge.ts';
import type { Tab } from '../features/tabs/index.ts';
import type { PanelViewModel } from './panel/panel-view-model.ts';

/** What the way back uses. */
export interface WebTabDeps {
  /** Selects and opens tabs. */
  bridge: Pick<OyaBrowser, 'activateTab' | 'newTab'>;
  /** The workspace panel. */
  panel: Pick<PanelViewModel, 'open'>;
}

/** The way back to a web tab. */
export class WebTabReturn {
  /** The tabs as the strip last had them. */
  private tabs: readonly Tab[] = [];
  /** The web tab (or start page) the person was on last. */
  private last?: number;
  /** The main process and the panel. */
  private readonly deps: WebTabDeps;

  /** Returns through `deps`. */
  constructor(deps: WebTabDeps) {
    this.deps = deps;
  }

  /** The strip moved: remember the tab in view when it is not a shell page. */
  see(tabs: readonly Tab[]): void {
    this.tabs = tabs;
    const active = tabs.find((tab) => tab.active);
    if (active && !active.collection) this.last = active.id;
  }

  /** From a shell page: back to the last web tab (a new one if it is gone), with the panel on Record. Nothing on a web tab. */
  async go(): Promise<void> {
    if (!this.tabs.find((tab) => tab.active)?.collection) return;
    const there = this.tabs.some((tab) => tab.id === this.last);
    await (there ? this.deps.bridge.activateTab(this.last!) : this.deps.bridge.newTab());
    await this.deps.panel.open('record');
  }
}
