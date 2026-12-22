/**
 * The workspace panel's panes, and where each one's tab is: in the row, or under "More".
 */

/** Every pane, by name: Ask, the model settings, Routines, Record (the studio), Playbooks and the Inspect tools. */
export const PANES = ['chat', 'model', 'playbooks', 'routines', 'record', 'actions', 'network', 'source'] as const;

/** A pane's name. */
export type Pane = (typeof PANES)[number];

/** Panes grouped under Inspect. */
export const INSPECT_PANES: readonly Pane[] = ['actions', 'network', 'source'];

/** A tab: the pane it shows and what it says. */
export interface PaneTab {
  /** The pane. */
  pane: Pane;
  /** The tab's label. */
  label: string;
}

/** The tabs in the row, in order: what a person reaches for daily. */
export const ROW_TABS: readonly PaneTab[] = [
  { pane: 'chat', label: 'Ask' },
  { pane: 'model', label: 'Model' },
  { pane: 'record', label: 'Record' },
  { pane: 'routines', label: 'Routines' },
];

/** The tools under "More", in order; Inspect stands for its three panes. */
export const MORE_TABS: readonly PaneTab[] = [
  { pane: 'playbooks', label: 'Playbooks' },
  { pane: 'actions', label: 'Inspect' },
];

/** The id of the "More" button, which labels the panes it opens. */
export const MORE_ID = 'tools-more';

/** Whether `pane` is one of the Inspect tools. */
export const isInspect = (pane: Pane): boolean => INSPECT_PANES.includes(pane);

/** The tool under "More" that `pane` belongs to, if it is not in the row. */
export const moreTabFor = (pane: Pane): PaneTab | undefined =>
  MORE_TABS.find((tab) => tab.pane === pane || (tab.pane === 'actions' && isInspect(pane)));

/** The id of the control that labels `pane`: its tab in the row, or the "More" button. */
export const tabIdFor = (pane: Pane): string => (moreTabFor(pane) ? MORE_ID : 'tool-tab-' + pane);
