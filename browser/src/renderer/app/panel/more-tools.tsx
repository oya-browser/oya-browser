/**
 * The "More" control at the end of the tool tabs: three dots that open a menu
 * of the tools kept out of the row (Playbooks, Inspect). It is always the dots
 * alone, so the row never shifts; while one of its tools is the pane in view it
 * is drawn as the selected tab and named for it ("More tools: Playbooks").
 */
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useClickOutside, useEscapeKey, useViewModel } from '../../hooks/index.ts';
import { Icon } from '../../ui/index.ts';
import type { PanelViewModel } from './panel-view-model.ts';
import { MORE_ID, MORE_TABS, moreTabFor, type PaneTab } from './constants.ts';

/** What the control and its menu are given. */
interface MoreProps {
  /** The panel. */
  panel: PanelViewModel;
}

/** What the menu is given. */
interface MenuProps extends MoreProps {
  /** The tool in view, if it is one of the menu's. */
  shown: PaneTab | undefined;
  /** Closes the menu and returns focus to the button. */
  close: () => void;
}

/** The control's name. */
const MORE_LABEL = 'More tools';

/** Up and Down move between the menu's items, wrapping round. */
function menuKey(event: KeyboardEvent<HTMLDivElement>): void {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
  event.preventDefault();
  const items = [...event.currentTarget.querySelectorAll<HTMLElement>('button')];
  const step = event.key === 'ArrowDown' ? 1 : items.length - 1;
  items[(items.indexOf(document.activeElement as HTMLElement) + step) % items.length]?.focus();
}

/** The menu: one radio item per tool, the one in view checked; opening it focuses that one, or the first. */
function MoreMenu({ panel, shown, close }: MenuProps) {
  const choose = (tab: PaneTab) => (tab.pane === 'actions' ? panel.showInspect() : panel.show(tab.pane), close());
  const menu = useRef<HTMLDivElement>(null);
  // Once, as it opens: a later redraw (the window resizing) must not pull focus back.
  useEffect(() => menu.current?.querySelector<HTMLElement>('[aria-checked="true"], button')?.focus(), []);
  return (
    <div className="routine-menu more-menu" id="tools-more-menu" role="menu" ref={menu} onKeyDown={menuKey}>
      {MORE_TABS.map((tab) => (
        <button
          key={tab.pane}
          type="button"
          role="menuitemradio"
          aria-checked={tab === shown}
          data-pane={tab.pane}
          onClick={() => choose(tab)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

/** The menu's open state, closed by Escape or a press outside, with focus handed back to the button. */
function useMoreMenu() {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  const close = useCallback(() => (setOpen(false), root.current?.querySelector('button')?.focus()), []);
  const inside = useCallback((target: Node) => !!root.current?.contains(target), []);
  useClickOutside(open, inside, close);
  useEscapeKey(open, close);
  return { open, setOpen, root, close };
}

/** The three dots, and the menu under them. */
export function MoreTools({ panel }: MoreProps) {
  const { pane } = useViewModel(panel);
  const { open, setOpen, root, close } = useMoreMenu();
  const shown = moreTabFor(pane);
  return (
    <span className="more-tools" ref={root}>
      <button
        type="button"
        id={MORE_ID}
        className={shown ? 'dev-tab dev-more active' : 'dev-tab dev-more'}
        aria-label={shown ? `${MORE_LABEL}: ${shown.label}` : MORE_LABEL}
        title={MORE_LABEL}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        onKeyDown={(event) => event.key === 'ArrowDown' && (event.preventDefault(), setOpen(true))}
      >
        <Icon name="more" />
      </button>
      {open && <MoreMenu panel={panel} shown={shown} close={close} />}
    </span>
  );
}
