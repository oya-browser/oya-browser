/**
 * Keeps agents' pages rendering while the person shows another tab in the same
 * window. Stock Electron stops painting a view that was never mounted, and refuses to
 * capture it, so an agent's screenshots and the live view would go blank. Each
 * agent's view stays mounted beneath the shown one, with its bounds; over the start
 * page (the shell itself, not a view) or under an overlay they are taken off, which is
 * safe once mounted. One never mounted is first given the page's size: a page left at
 * 0x0 shows an agent nothing to click.
 */
import type { BrowserView, BrowserWindow } from 'electron';
import type { AppServices } from '../app/services.ts';
import { agentPageBounds } from './bookmarks-bar.ts';

/** What the stack reads: the agents' tabs and this window's tabs. */
type Deps = Pick<AppServices, 'agentTab' | 'tabs' | 'overlays' | 'layout' | 'config'>;

/** The agents' views this window holds but does not show. */
function hiddenAgentViews(deps: Deps): BrowserView[] {
  if (!deps.agentTab.scoped()) return [];
  const claimed = deps.agentTab.claimed();
  const shown = deps.tabs.getShownView();
  const views = deps.tabs.list.filter((t) => claimed.includes(t.id) && !t.window).map((t) => t.view as BrowserView);
  return views.filter((view) => view !== shown && view.webContents && !view.webContents.isDestroyed());
}

/**
 * Shows only `view` (or no view, over the start page). Electron 44's own
 * setBrowserView removes the old views while walking the same list it removes
 * from, so every other one stays on: a stale page then shows under a new tab,
 * with its old bounds. getBrowserViews() hands back a copy, so this walk is safe.
 */
export function mountOnly(win: BrowserWindow, view: BrowserView | null): void {
  for (const mounted of win.getBrowserViews()) if (mounted !== view) win.removeBrowserView(mounted);
  if (view && !win.getBrowserViews().includes(view)) win.addBrowserView(view);
}

/** Mounts the agents' views beneath the shown view with its bounds, or takes them off when nothing covers them. */
export function keepAgentRendering(deps: Deps, win: BrowserWindow, shield: BrowserView | null): void {
  const agents = hiddenAgentViews(deps);
  const shown = deps.tabs.getShownView();
  if (!shown || deps.overlays.names.size) {
    for (const agent of agents) primeView(deps, win, agent);
    // Released tabs can still be mounted underneath the page that just left.
    return mountOnly(win, null);
  }
  for (const agent of agents) agent.setBounds(agentPageBounds(deps.config, shown.getBounds()));
  stackBeneath(win, agents, shown, shield);
}

/** Give a new agent view a usable viewport before clearing the stack. */
function primeView(deps: Deps, win: BrowserWindow, agent: BrowserView): void {
  if (!agent.getBounds().width && deps.layout.page) {
    agent.setBounds(agentPageBounds(deps.config, deps.layout.page));
    win.addBrowserView(agent);
  }
}

/** Retire released views before a resize exposes their old bounds. Keep the page and shield above live claims. */
function stackBeneath(win: BrowserWindow, agents: BrowserView[], shown: BrowserView, shield: BrowserView | null): void {
  const views = win.getBrowserViews();
  const front = views.filter((view) => view === shown || view === shield);
  for (const view of views) if (!front.includes(view) && !agents.includes(view)) win.removeBrowserView(view);
  if (agents.every((agent, i) => views.indexOf(agent) === i)) return;
  for (const agent of agents) if (!views.includes(agent)) win.addBrowserView(agent);
  for (const view of front) win.setTopBrowserView(view);
}
