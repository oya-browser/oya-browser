/**
 * The bookmarks bar under the toolbar: the profile's bookmarks a click away, shown
 * unless the person turns it off (View > Always Show Bookmarks Bar, Cmd/Ctrl+Shift+B,
 * or the bar's own Hide). Turning it on or off re-lays every window, since the page
 * sits below it.
 */
import type { AppServices } from '../app/services.ts';
import type { Rectangle } from 'electron';
import type { ConfigStore } from '../app/config-store.ts';
import { BOOKMARKS_BAR_HEIGHT, BOOKMARKS_BAR_ITEMS, CHROME_HEIGHT } from './constants.ts';

/** What the bar reads and moves. */
type Deps = Pick<AppServices, 'config' | 'library' | 'windows' | 'layout' | 'shell'>;

/** What the shell is told: whether the bar shows, and the bookmarks on it. */
export interface BookmarksBarState {
  /** Whether it shows. */
  shown: boolean;
  /** Every bookmarked address, so the toolbar's star knows whether the page is saved. */
  saved: string[];
  /** The newest bookmarks first, as many as fit a bar. */
  bookmarks: Array<{ /** The address. */ url: string; /** The title. */ title: string }>;
  /** Lets the shell read it as a payload. */
  [key: string]: unknown;
}

/** Whether the bar shows: on unless the person turned it off. */
export const bookmarksBarShown = (config: Pick<ConfigStore, 'values'>): boolean =>
  config.values.ui?.bookmarksBar !== false;

/**
 * How tall the window's chrome is: the strip and toolbar, and the row under them when something is in it:
 * the bookmarks bar, or the agent banner (`agentRow`), which takes the bar's place so the agent's page keeps its size.
 */
export const chromeHeight = (config: Pick<ConfigStore, 'values'>, agentRow = false): number =>
  CHROME_HEIGHT + (agentRow || bookmarksBarShown(config) ? BOOKMARKS_BAR_HEIGHT : 0);

/**
 * Where an agent's hidden page sits, given the shown page's bounds: always below the banner's row, as when it is
 * shown. Without this, showing or leaving an agent's tab with the bookmarks bar off would resize its page mid-run.
 */
export function agentPageBounds(config: Pick<ConfigStore, 'values'>, shown: Rectangle): Rectangle {
  const y = Math.max(shown.y, chromeHeight(config, true));
  return { ...shown, y, height: Math.max(1, shown.y + shown.height - y) };
}

/** The bar as the shell draws it. */
export function bookmarksBar(deps: Pick<Deps, 'config' | 'library'>): BookmarksBarState {
  const all = deps.library.snapshot().bookmarks;
  const bookmarks = all.slice(0, BOOKMARKS_BAR_ITEMS).map(({ url, title }) => ({ url, title }));
  return { shown: bookmarksBarShown(deps.config), saved: all.map((entry) => entry.url), bookmarks };
}

/** Tells every window's shell what the bar shows (after a bookmark changed, or the bar was turned on or off). */
export function announceBookmarks(deps: Deps): void {
  const state = bookmarksBar(deps);
  if (deps.windows) deps.windows.each((scope) => scope.shell.send('bookmarks-bar', state));
  else deps.shell.send('bookmarks-bar', state);
}

/** Shows or hides the bar, remembers it, and re-lays every window under it. */
export function setBookmarksBar(deps: Deps, shown: boolean): void {
  const ui = { ...deps.config.values.ui, bookmarksBar: shown };
  deps.config.merge({ ui });
  deps.config.save();
  if (deps.windows) deps.windows.each((scope) => scope.layout.layoutActiveTab());
  else deps.layout.layoutActiveTab();
  announceBookmarks(deps);
}
