/**
 * Pages the shell draws in a tab of their own (the library's collections, the
 * workflow studio's full page): opened once per window, then an ordinary tab
 * to select, close or move. The tab's web view stays blank; what the page is
 * is native metadata on the tab, never an address a website could claim.
 */
import type { AppServices } from '../app/services.ts';
import { HOME_URL } from './constants.ts';
import type { ShellPageKind } from '../../shared/library.ts';

/** What opening a shell page uses. */
export type ShellPageDeps = Pick<AppServices, 'tabs' | 'persona' | 'agentTab'>;

/** Each page's tab title. */
const TITLES: Record<ShellPageKind, string> = {
  bookmarks: 'Bookmarks',
  history: 'History',
  downloads: 'Downloads',
  workflows: 'Workflows',
};

/** Opens the page, or selects its tab when it is already open. Refused while an agent holds the browser. */
export function showShellPage(deps: ShellPageDeps, kind: ShellPageKind): void {
  deps.agentTab.requireFor(null);
  const existing = deps.tabs.list.find((tab) => tab.collection === kind);
  if (existing) return deps.tabs.activateTab(existing.id);
  const id = deps.tabs.createTab(HOME_URL, false);
  const page = { collection: kind, libraryPartition: deps.persona.partitionName() };
  Object.assign(deps.tabs.find(id)!, page, { title: TITLES[kind], url: `oya://${kind}` });
  deps.tabs.activateTab(id);
}
