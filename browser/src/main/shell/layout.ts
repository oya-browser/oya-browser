/**
 * Where the page sits in the window: below the toolbar, beside (or, when the
 * window is narrow, above) the dev panel. The panel slides open and shut, each
 * tab keeps its own open or shut, and its width is remembered.
 */
import { isHome } from '../tabs/home.ts';
import { chromeHeight } from './bookmarks-bar.ts';
import type { BrowserView, Rectangle, WebContents } from 'electron';
import type { AppServices } from '../app/services.ts';
import { shellLayout } from './shell-layout.ts';
import {
  PANEL_WIDTH,
  PANEL_MIN_WIDTH,
  PANEL_MAX_WIDTH,
  PANEL_SAVE_DELAY_MS,
  PANEL_MOTION_MS,
  PANEL_FRAME_MS,
  PANEL_EASE_POWER,
} from './constants.ts';

/** The services the layout uses. */
type Deps = Pick<AppServices, 'tabs' | 'shell' | 'shield' | 'config' | 'findBar' | 'control' | 'agentTab'>;

/** The dev panel's state and the active tab's bounds. */
export class PanelLayout {
  /** The tabs whose panel is open: each tab keeps its own, so closing it on one leaves the others. */
  private readonly openTabs = new Set<number | null>();
  /** The panel's width, as the person last dragged it. */
  width: number = PANEL_WIDTH;
  /** How far open the panel is drawn, 0 to 1. */
  progress = 0;
  /** Where a web page sits in the window, kept for an agent's page that no shown page can lend its size. */
  page: Rectangle | null = null;
  /** A saved login is offered for the page in view; its row takes the bookmarks bar's place, as the agent banner's does. */
  offerRow = false;
  /** The chrome's height as last laid out, so a control change that moves nothing lays out nothing. */
  private top = 0;
  /** The slide animation, while it runs. */
  private motionTimer: NodeJS.Timeout | undefined = undefined;
  /** A pending save of the panel width. */
  private saveTimer: NodeJS.Timeout | undefined = undefined;
  /** Pages in HTML full screen (a video's full-screen button): their tab covers the whole window, as in Chrome. */
  private fullScreen = new WeakSet<WebContents>();
  /** The main-process services. */
  private readonly deps: Deps;

  /** `deps` is the main-process context (see src/main/main.ts). */
  constructor(deps: Deps) {
    this.deps = deps;
  }

  /** Whether the shown tab's panel is open (or opening). */
  get open(): boolean {
    return this.openTabs.has(this.deps.tabs.shownTabId);
  }

  /** Opens or closes the shown tab's panel. */
  set open(value: boolean) {
    const id = this.deps.tabs.shownTabId;
    if (value) this.openTabs.add(id);
    else this.openTabs.delete(id);
  }

  /** Opens tab `id`'s panel before it shows: a site tab opened from one with the panel open keeps it open. */
  openFor(id: number): void {
    this.openTabs.add(id);
  }

  /** A tab about to show `url`: a site keeps the panel the person was looking at; a new start page does not. */
  inherit(id: number, url: string): void {
    if (this.open && !isHome(url)) this.openFor(id);
  }

  /** Lays out the shell at `progress` (a number mid-slide; anything else means settled). */
  layoutActiveTab(progress?: number): void {
    if (typeof progress !== 'number') {
      clearInterval(this.motionTimer);
      progress = this.open ? 1 : 0;
    }
    this.progress = progress;
    if (this.deps.shell.window) this.apply(this.deps.tabs.getShownView(), progress);
  }

  /** The chrome's height now: the agent banner's row counts while an agent holds the shown tab, and a sign-in offer's while it is up. */
  private chromeTop(): number {
    const { config, findBar, control, agentTab, tabs } = this.deps;
    const { mode, connected, localClients } = control.snapshot();
    // A lone local command, offline, holds the page for a moment: a row coming and going would move its next click.
    const holds = mode === 'agent' && (connected || localClients > 0);
    const agentRow = holds && !agentTab.humanMay(tabs.shownTabId);
    return chromeHeight(config, agentRow || this.offerRow) + findBar.height();
  }

  /** Control or a sign-in offer moved: makes or removes the row where the bookmarks bar is off, leaving a panel mid-slide alone. */
  syncAgentRow(): void {
    if (this.chromeTop() !== this.top) this.layoutActiveTab(this.progress);
  }

  /** Tells the shell the layout, moves the page, and keeps the shield over it. */
  private apply(view: BrowserView | null, progress: number): void {
    const bounds = this.deps.shell.window!.getContentBounds(); // layoutActiveTab checked it
    this.top = this.chromeTop();
    const layout = shellLayout(bounds.width, bounds.height, progress, this.width, this.top);
    this.deps.shell.send('shell-layout', { ...layout, panelOpen: this.open });
    const whole = { x: 0, y: 0, width: bounds.width, height: bounds.height };
    this.page = view && this.coversWindow(view) ? whole : layout.page;
    if (view && this.deps.shell.browsingMode) view.setBounds(this.page);
    this.deps.shield.sync();
  }

  /**
   * Whether the page covers the whole window: in HTML full screen, and only while the window is too. Leaving through
   * the window (the green button, Ctrl-Cmd-F) keeps the page in full screen, and it would hide the toolbar for good.
   */
  private coversWindow(view: BrowserView): boolean {
    return this.fullScreen.has(view.webContents) && !!this.deps.shell.window?.isFullScreen();
  }

  /**
   * The window left full screen: no page covers it any more. A page asked for full screen while the window was
   * leaving it may never report that it left, and it would hide the toolbar every time the window went full screen.
   */
  windowLeftFullScreen(): void {
    this.fullScreen = new WeakSet<WebContents>();
    this.layoutActiveTab();
  }

  /**
   * A page entered or left HTML full screen. Electron makes the window full screen but leaves the page's view below
   * the toolbar, so without this a full-screen video keeps the tab strip and toolbar over it.
   */
  setFullScreen(contents: WebContents, on: boolean): void {
    if (on) this.fullScreen.add(contents);
    else this.fullScreen.delete(contents);
    this.layoutActiveTab();
  }

  /** Opens or closes the panel, sliding unless the person prefers reduced motion. */
  toggle(reducedMotion = false): boolean {
    this.open = !this.open;
    clearInterval(this.motionTimer);
    const from = this.progress;
    if (reducedMotion) this.layoutActiveTab();
    else this.slide(from, this.open ? 1 : 0);
    this.deps.shell.send('dev-panel-state', this.open);
    return this.open;
  }

  /** Animates from one openness to another. */
  private slide(from: number, target: number): void {
    const started = performance.now();
    const tick = (): void => this.frame(from, target, started);
    this.motionTimer = setInterval(tick, PANEL_FRAME_MS);
    tick();
  }

  /** One frame of the slide, eased out. */
  private frame(from: number, target: number, started: number): void {
    if (!this.deps.shell.alive()) return clearInterval(this.motionTimer);
    const elapsed = Math.min(1, (performance.now() - started) / PANEL_MOTION_MS);
    const eased = 1 - Math.pow(1 - elapsed, PANEL_EASE_POWER);
    this.layoutActiveTab(from + (target - from) * eased);
    if (elapsed === 1) clearInterval(this.motionTimer);
  }

  /** Opens the panel without a slide, for a result that should be seen now. */
  reveal(): void {
    if (this.open) return;
    this.open = true;
    this.layoutActiveTab();
    this.deps.shell.send('dev-panel-state', this.open);
  }

  /** Shuts the panel on every tab at once (sign-out): nothing stays open over the welcome screen. */
  closeAll(): void {
    this.openTabs.clear();
    clearInterval(this.motionTimer);
    this.progress = 0;
    this.layoutActiveTab();
    this.deps.shell.send('dev-panel-state', false);
  }

  /** The person dragged the panel edge: clamp, remember, relayout. */
  resize(width: number): number {
    if (!Number.isFinite(width)) return this.width;
    this.width = Math.max(PANEL_MIN_WIDTH, Math.min(width, PANEL_MAX_WIDTH));
    this.deps.config.values.ui = { ...this.deps.config.values.ui, panelWidth: this.width };
    this.scheduleSave();
    this.layoutActiveTab();
    return this.width;
  }

  /** Saves the width once the drag settles. */
  private scheduleSave(): void {
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      this.saveTimer = undefined;
      this.deps.config.save();
    }, PANEL_SAVE_DELAY_MS);
  }

  /** On quit: stop the slide and write any unsaved width now. */
  flush(): void {
    clearInterval(this.motionTimer);
    if (!this.saveTimer) return;
    clearTimeout(this.saveTimer);
    this.deps.config.save();
  }
}
