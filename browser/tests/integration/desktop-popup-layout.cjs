/** The desktop shell must resize its embedded page even while a real popup is the command target. */
const assert = require('node:assert/strict');
const { once } = require('node:events');

/** Give the local page a real child window and keep its window.open reference live. */
async function openPopup(page) {
  const created = once(page.webContents, 'did-create-window');
  await page.webContents.executeJavaScript(
    'window.child = window.open("about:blank", "layout", "popup"); !!child',
    true,
  );
  const [popup] = await created;
  return popup;
}

/** Resize the native window and wait for its page to follow, then restore the original size. */
async function resize(win, page, until) {
  const [width, height] = win.getContentSize();
  const before = page.getBounds();
  const change = 32;
  win.setContentSize(width, height - change);
  await until(() => page.getBounds().height === before.height - change);
  win.setContentSize(width, height);
  await until(() => page.getBounds().height === before.height);
}

/** Opening the tools can take space from either axis, depending on window width. */
async function toggleTools(win, page, call, until) {
  const { width, height } = page.getBounds();
  await call(win, 'toggleDevPanel');
  await until(() => page.getBounds().width < width || page.getBounds().height < height);
  await call(win, 'toggleDevPanel');
  await until(() => page.getBounds().width === width && page.getBounds().height === height);
}

/** Read the selected command target from the live shell. */
const selected = (win) =>
  win.webContents.executeJavaScript('Number(document.querySelector(".tab-item.active")?.dataset.id)');

/** The popup stays selected on the strip while Home keeps filling the shell without an embedded view. */
async function checkHome(win, home, call, until) {
  const id = await selected(win);
  await call(win, 'activateTab', home);
  await until(async () => (await selected(win)) === home);
  await call(win, 'activateTab', id);
  await until(async () => (await selected(win)) === id);
  assert.equal(await win.webContents.executeJavaScript('document.querySelector("#start-page").hidden'), false);
  assert.deepEqual(win.getBrowserViews(), []);
}

/** Open a distinct local document so the provisional blank used for protection cannot satisfy readiness. */
async function openPage(win, call, until) {
  const url = 'data:text/html,' + encodeURIComponent('<title>Popup opener</title>');
  const tab = await call(win, 'newTab', url);
  const page = await until(() => win.getBrowserViews().find((v) => v.webContents.getTitle() === 'Popup opener'));
  await until(async () => !page.webContents.isLoading() && (await selected(win)) === tab);
  return { tab, page };
}

/** Exercise the native resize listener, panel animation and popup return in the disposable Oya profile. */
module.exports = async function popupLayout({ win, call, until }) {
  const home = await selected(win);
  const { tab, page } = await openPage(win, call, until);
  const popup = await openPopup(page);
  await resize(win, page, until);
  await toggleTools(win, page, call, until);
  assert.equal(await page.webContents.executeJavaScript('child.closed'), false);
  assert.notEqual(await selected(win), tab);
  await checkHome(win, home, call, until);
  popup.close();
  await until(() => popup.isDestroyed() && win.getBrowserViews().includes(page));
  await call(win, 'closeTab', tab);
};
