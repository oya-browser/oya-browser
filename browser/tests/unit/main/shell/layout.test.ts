/**
 * Unit tests for PanelLayout: page bounds, the eased slide, the clamped and
 * debounced width, and the flush on quit.
 */
import { describe, it, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { PanelLayout } from '../../../../src/main/shell/layout.ts';
import { mainCtx, FakeBrowserView } from '../../support/main-ctx.cjs';
import { setup } from '../../support/browser-windows.ts';
import { shellLayout } from '../../../../src/main/shell/shell-layout.ts';
import { BOOKMARKS_BAR_HEIGHT, CHROME_HEIGHT, FIND_BAR_HEIGHT } from '../../../../src/main/shell/constants.ts';

it('resizes the embedded page while the selected popup keeps its own window', (t) => {
  const { root, primary } = setup(t);
  const { tabs, shell, layout } = primary;
  const opener = tabs.createTab('https://opener.test/');
  const page = tabs.getActiveView();
  const popup = new root.electron.BrowserWindow();
  const id = tabs.adoptWindow(popup);
  shell.window.emit('resize');
  const before = page.getBounds();
  layout.toggle(true);
  shell.window.emit('resize');
  assert.ok(page.getBounds().width < before.width);
  assert.deepEqual(page.getBounds(), layout.page);
  assert.equal(tabs.activeTabId, id);
  assert.equal(tabs.getActiveView().webContents, popup.webContents);
  assert.deepEqual(shell.window.getBrowserViews(), [page]);
  popup.close();
  assert.equal(tabs.activeTabId, opener);
  assert.equal(layout.open, true);
  layout.toggle(true);
  assert.deepEqual(page.getBounds(), before);
});

it('keeps fullscreen and panel animation on the last page shown behind a reselected popup', (t) => {
  const { root, primary } = setup(t);
  const { tabs, shell, layout } = primary;
  const opener = tabs.createTab('https://opener.test/');
  const original = tabs.getActiveView();
  const popup = new root.electron.BrowserWindow();
  const id = tabs.adoptWindow(popup);
  tabs.createTab('https://second.test/');
  const second = tabs.getActiveView();
  tabs.selectTab(id);
  layout.layoutActiveTab(0.5);
  assert.ok(second.getBounds().width < original.getBounds().width);
  shell.window.fullScreen = true;
  layout.setFullScreen(second.webContents, true);
  shell.window.emit('enter-full-screen');
  assert.deepEqual(second.getBounds(), shell.window.getContentBounds());
  shell.window.fullScreen = false;
  shell.window.emit('leave-full-screen');
  assert.deepEqual(second.getBounds(), original.getBounds());
  popup.close();
  assert.equal(tabs.activeTabId, opener);
  assert.deepEqual(shell.window.getBrowserViews(), [original]);
});

describe('PanelLayout', () => {
  let ctx: any, view: any;
  beforeEach(() => {
    mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
    ctx = mainCtx({ layout: PanelLayout });
    view = new FakeBrowserView();
    ctx.tabs = { shownTabId: null, getShownView: () => view };
  });
  afterEach(() => mock.timers.reset());

  it('places the page below the toolbar and the bookmarks bar, beside the closed panel', () => {
    const top = CHROME_HEIGHT + BOOKMARKS_BAR_HEIGHT;
    ctx.layout.layoutActiveTab();
    assert.deepEqual(view.bounds, shellLayout(1280, 800, 0, 360, top).page);
    assert.deepEqual(ctx.shell.sentOn('shell-layout')[0], { ...shellLayout(1280, 800, 0, 360, top), panelOpen: false });
  });

  it("gives the bookmarks bar's rows back to the page when the person hides it", () => {
    ctx.config.values.ui = { bookmarksBar: false };
    ctx.layout.layoutActiveTab();
    assert.equal(view.bounds.y, CHROME_HEIGHT);
    assert.equal(ctx.shell.sentOn('shell-layout')[0].chromeHeight, CHROME_HEIGHT);
  });

  describe('while an agent holds the shown tab', () => {
    /** An agent of the server claims the shown tab. */
    const claim = () => {
      ctx.tabs.shownTabId = 1;
      ctx.control.state = { mode: 'agent', mine: false, interactive: false, connected: true, localClients: 0 };
      ctx.agentTab.claim(1);
      ctx.layout.syncAgentRow();
    };

    it('leaves the page exactly where it was: the banner takes the bookmarks row', () => {
      ctx.layout.layoutActiveTab();
      const before = view.bounds;
      const sent = ctx.shell.sentOn('shell-layout').length;
      claim();
      assert.equal(view.bounds, before, 'not even set again');
      assert.equal(ctx.shell.sentOn('shell-layout').length, sent);
    });

    it('makes the row where the bookmarks bar is off, and gives it back after', () => {
      ctx.config.values.ui = { bookmarksBar: false };
      ctx.layout.layoutActiveTab();
      claim();
      assert.equal(view.bounds.y, CHROME_HEIGHT + BOOKMARKS_BAR_HEIGHT);
      ctx.agentTab.release();
      ctx.layout.syncAgentRow();
      assert.equal(view.bounds.y, CHROME_HEIGHT);
    });

    it('makes no row on the person’s own tab', () => {
      ctx.config.values.ui = { bookmarksBar: false };
      claim();
      ctx.tabs.shownTabId = 2;
      ctx.layout.layoutActiveTab();
      assert.equal(view.bounds.y, CHROME_HEIGHT);
    });

    it('does not move the page for a lone local command while offline', () => {
      ctx.config.values.ui = { bookmarksBar: false };
      ctx.layout.layoutActiveTab();
      ctx.tabs.shownTabId = 1;
      ctx.control.state = { mode: 'agent', mine: false, interactive: false, connected: false, localClients: 0 };
      ctx.layout.syncAgentRow();
      assert.equal(view.bounds.y, CHROME_HEIGHT);
      ctx.control.state = { ...ctx.control.state, localClients: 1 };
      ctx.layout.syncAgentRow();
      assert.equal(view.bounds.y, CHROME_HEIGHT + BOOKMARKS_BAR_HEIGHT, 'an attached client holds it');
    });

    it('does not cut a panel slide short', () => {
      ctx.config.values.ui = { bookmarksBar: false };
      ctx.layout.layoutActiveTab();
      ctx.tabs.shownTabId = 1;
      ctx.layout.toggle();
      const { progress } = ctx.layout;
      claim();
      assert.equal(ctx.layout.progress, progress);
      assert.ok(progress < 1);
    });
  });

  it('makes a row for a sign-in offer only where the bookmarks bar is off', () => {
    for (const [bookmarksBar, moved] of [
      [true, 0],
      [false, BOOKMARKS_BAR_HEIGHT],
    ] as const) {
      ctx.config.values.ui = { bookmarksBar };
      ctx.layout.offerRow = false;
      ctx.layout.layoutActiveTab();
      const before = view.bounds.y;
      ctx.layout.offerRow = true;
      ctx.layout.syncAgentRow();
      assert.equal(view.bounds.y - before, moved);
    }
  });

  it('moves the page down by the find bar while it is open on the shown tab', () => {
    ctx.findBar.height = () => FIND_BAR_HEIGHT;
    ctx.layout.layoutActiveTab();
    assert.equal(view.bounds.y, CHROME_HEIGHT + BOOKMARKS_BAR_HEIGHT + FIND_BAR_HEIGHT);
    assert.equal(
      ctx.shell.sentOn('shell-layout')[0].chromeHeight,
      CHROME_HEIGHT + BOOKMARKS_BAR_HEIGHT + FIND_BAR_HEIGHT,
    );
  });

  it('replays the open interaction state with geometry after shell load or resize', () => {
    ctx.layout.reveal();
    ctx.layout.layoutActiveTab();
    assert.equal(ctx.shell.sentOn('shell-layout').at(-1).panelOpen, true);
  });

  it('closing disables interaction while the panel is still animating onscreen', () => {
    ctx.layout.reveal();
    ctx.layout.toggle();
    const snapshot = ctx.shell.sentOn('shell-layout').at(-1);
    assert.equal(snapshot.panelOpen, false);
    assert.ok(snapshot.progress > 0);
  });

  it('a page in HTML full screen covers the whole window, and returns below the toolbar when it leaves', () => {
    ctx.shell.window.fullScreen = true;
    ctx.layout.setFullScreen(view.webContents, true);
    assert.deepEqual(view.bounds, { x: 0, y: 0, width: 1280, height: 800 });
    ctx.layout.setFullScreen(view.webContents, false);
    assert.deepEqual(view.bounds, shellLayout(1280, 800, 0, 360, CHROME_HEIGHT + BOOKMARKS_BAR_HEIGHT).page);
  });

  it('gives the toolbar back when the window leaves full screen while the page is still in it', () => {
    ctx.shell.window.fullScreen = true;
    ctx.layout.setFullScreen(view.webContents, true);
    ctx.shell.window.fullScreen = false;
    ctx.layout.layoutActiveTab();
    assert.deepEqual(view.bounds, shellLayout(1280, 800, 0, 360, CHROME_HEIGHT + BOOKMARKS_BAR_HEIGHT).page);
  });

  it('forgets a full-screen page once the window leaves full screen, so it never hides the toolbar again', () => {
    ctx.shell.window.fullScreen = true;
    ctx.layout.setFullScreen(view.webContents, true);
    ctx.shell.window.fullScreen = false;
    ctx.layout.windowLeftFullScreen();
    ctx.shell.window.fullScreen = true;
    ctx.layout.layoutActiveTab();
    assert.deepEqual(view.bounds, shellLayout(1280, 800, 0, 360, CHROME_HEIGHT + BOOKMARKS_BAR_HEIGHT).page);
  });

  it('leaves the page alone outside browsing mode', () => {
    ctx.shell.browsingMode = false;
    ctx.layout.layoutActiveTab();
    assert.deepEqual(view.bounds, { x: 0, y: 0, width: 0, height: 0 });
  });

  it('opens at once when the person prefers reduced motion', () => {
    assert.equal(ctx.layout.toggle(true), true);
    assert.equal(ctx.layout.progress, 1);
    assert.deepEqual(ctx.shell.sentOn('dev-panel-state'), [true]);
  });

  it('slides open over the motion time and settles fully open', () => {
    const clock = mock.method(performance, 'now', () => 0);
    ctx.layout.toggle();
    assert.equal(ctx.layout.progress, 0);
    clock.mock.mockImplementation(() => 110);
    mock.timers.tick(16);
    assert.ok(ctx.layout.progress > 0.5 && ctx.layout.progress < 1, 'eased past halfway at half time');
    clock.mock.mockImplementation(() => 500);
    mock.timers.tick(16);
    assert.equal(ctx.layout.progress, 1);
  });

  it('stops sliding once the window is gone', () => {
    mock.method(performance, 'now', () => 0);
    ctx.layout.toggle();
    ctx.shell.window.destroyed = true;
    const sent = ctx.shell.sent.length;
    mock.timers.tick(160);
    assert.equal(ctx.shell.sent.length, sent);
  });

  it('clamps the width, saves it once the drag settles, and ignores non-numbers', () => {
    assert.equal(ctx.layout.resize(9999), 560);
    assert.equal(ctx.layout.resize(10), 320);
    assert.equal(ctx.layout.resize(Number.NaN), 320);
    assert.equal(ctx.config.saves, 0);
    mock.timers.tick(180);
    assert.equal(ctx.config.saves, 1);
    assert.equal(ctx.config.values.ui.panelWidth, 320);
  });

  it('writes an unsaved width on quit', () => {
    ctx.layout.resize(400);
    ctx.layout.flush();
    assert.equal(ctx.config.saves, 1);
    mock.timers.tick(1000);
    assert.equal(ctx.config.saves, 1);
  });

  it('reveals the panel once for a result, without a slide', () => {
    ctx.layout.reveal();
    ctx.layout.reveal();
    assert.equal(ctx.layout.open, true);
    assert.deepEqual(ctx.shell.sentOn('dev-panel-state'), [true]);
  });

  it('shuts the panel on every tab at sign-out and says so, with no slide left running', () => {
    ctx.tabs.shownTabId = 1;
    ctx.layout.toggle();
    ctx.tabs.shownTabId = 2;
    ctx.layout.toggle(true);
    ctx.layout.closeAll();
    assert.equal(ctx.layout.open, false);
    assert.equal(ctx.layout.progress, 0);
    ctx.tabs.shownTabId = 1;
    assert.equal(ctx.layout.open, false);
    assert.equal(ctx.shell.sentOn('dev-panel-state').at(-1), false);
  });

  it('a site tab opened from one with the panel open keeps it open; a start page stays shut', () => {
    ctx.tabs.shownTabId = 1;
    ctx.layout.toggle(true);
    ctx.layout.inherit(2, 'https://a.test/');
    ctx.layout.inherit(3, 'oya:home');
    ctx.tabs.shownTabId = 2;
    assert.equal(ctx.layout.open, true);
    ctx.tabs.shownTabId = 3;
    assert.equal(ctx.layout.open, false);
  });

  it('keeps the panel open or shut per tab, so closing it on one tab leaves the others', () => {
    ctx.tabs.shownTabId = 1;
    ctx.layout.toggle(true);
    ctx.tabs.shownTabId = 2;
    ctx.layout.toggle(true);
    ctx.layout.toggle(true);
    assert.equal(ctx.layout.open, false);
    ctx.tabs.shownTabId = 1;
    assert.equal(ctx.layout.open, true);
  });
});
