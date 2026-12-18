/**
 * Unit tests for Overlays: the page frozen as a backdrop, the bounded wait
 * for the shell to paint it, and the page restored when the last one goes.
 */
import { describe, it, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { Overlays } from '../../../../src/main/shell/overlays.ts';
import { mainCtx, FakeBrowserView } from '../../support/main-ctx.cjs';
import { setup } from '../../support/browser-windows.ts';
import { flush } from '../../support/fakes.cjs';

it('takes the restored opener off the window if a popup closes while the backdrop is painting', async (t) => {
  const { root, primary } = setup(t);
  const { tabs, shell, overlays, shield } = primary;
  const opener = tabs.createTab('https://opener.test/');
  const page = tabs.getShownView();
  const popup = new root.electron.BrowserWindow();
  const id = tabs.adoptWindow(popup);
  tabs.createTab('https://second.test/');
  tabs.selectTab(id);
  root.control.snapshot = () => ({ connected: true, mode: 'agent', interactive: false, localClients: 0 });
  root.agentTab.claim(opener);
  const showing = overlays.show('shell');
  await flush();
  const [backdrop] = shell.window.webContents.sentOn('page-backdrop');
  popup.close();
  assert.deepEqual(shell.window.getBrowserViews(), [page, shield.view]);
  overlays.backdropReady(backdrop.token);
  await showing;
  assert.deepEqual(shell.window.getBrowserViews(), []);
  overlays.hide('shell');
  assert.deepEqual(shell.window.getBrowserViews(), [page, shield.view]);
});

it('restores only the embedded page after an overlay closes with a popup selected', async (t) => {
  const { root, primary } = setup(t);
  const { tabs, shell, overlays } = primary;
  tabs.createTab('https://opener.test/');
  const page = tabs.getShownView();
  const popup = new root.electron.BrowserWindow();
  const id = tabs.adoptWindow(popup);
  const showing = overlays.show('shell');
  await flush();
  const [backdrop] = shell.window.webContents.sentOn('page-backdrop');
  overlays.backdropReady(backdrop.token);
  await showing;
  shell.window.emit('resize');
  assert.deepEqual(shell.window.getBrowserViews(), []);
  overlays.hide('shell');
  assert.deepEqual(shell.window.getBrowserViews(), [page]);
  assert.equal(tabs.activeTabId, id);
  popup.close();
});

describe('Overlays', () => {
  let ctx: any, page: any;
  beforeEach(() => {
    mock.timers.enable({ apis: ['setTimeout'] });
    ctx = mainCtx({ overlays: Overlays });
    page = new FakeBrowserView();
    ctx.tabs = { getActiveView: () => page, getShownView: () => page };
    ctx.shell.window.setBrowserView(page);
  });
  afterEach(() => mock.timers.reset());

  it('freezes the page as a backdrop, then takes the view away once painted', async () => {
    const shown = ctx.overlays.show('shell');
    await flush();
    const [backdrop] = ctx.shell.sentOn('page-backdrop');
    assert.equal(backdrop.image, 'data:image/png;base64,AA');
    ctx.overlays.backdropReady(backdrop.token);
    await shown;
    assert.deepEqual(ctx.shell.window.views, []);
    assert.ok(ctx.overlays.names.has('shell'));
  });

  it('stops waiting for the backdrop after a short while', async () => {
    const shown = ctx.overlays.show();
    await flush();
    mock.timers.tick(300);
    await shown;
    assert.ok(ctx.overlays.names.has('legacy'));
    assert.equal(ctx.overlays.backdropWaiters.size, 0);
  });

  it('abandons the pending overlay if the shell closes before the backdrop paints', async () => {
    const shown = ctx.overlays.show('shell');
    await flush();
    ctx.shell.window.destroyed = true;
    ctx.overlays.backdropReady(ctx.shell.sentOn('page-backdrop')[0].token);
    await shown;
    assert.equal(ctx.overlays.names.size, 0);
    assert.equal(ctx.overlays.backdropWaiters.size, 0);
  });

  it('ignores an overlay name it does not know', async () => {
    await ctx.overlays.show('evil');
    assert.equal(ctx.overlays.names.size, 0);
  });

  it('carries on when the page cannot be captured', async () => {
    page.webContents.capturePage = async () => {
      throw new Error('crashed');
    };
    await ctx.overlays.show('shell');
    assert.ok(ctx.overlays.names.has('shell'));
  });

  it('restores the page and clears the backdrop when the last overlay goes', () => {
    ctx.overlays.names.add('shell').add('legacy');
    ctx.shell.window.setBrowserView(null);
    ctx.overlays.hide('shell');
    assert.deepEqual(ctx.shell.window.views, []);
    ctx.overlays.hide();
    assert.deepEqual(ctx.shell.window.views, [page]);
    assert.deepEqual(ctx.shell.sentOn('page-backdrop'), [null]);
  });
});
