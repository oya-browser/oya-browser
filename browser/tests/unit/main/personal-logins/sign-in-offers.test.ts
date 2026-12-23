/** When a saved login is offered on a sign-in page, and everything that must keep it from being. */
import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { randomUUID } from 'node:crypto';
import { LOGIN_FILL, OFFER_SETTLE_MS, type SignInOffer } from '../../../../src/shared/personal-logins.ts';
import { entry, origin, signedIn } from '../../support/signed-in.ts';

/** A saved login and its page, with what the shell was last told and what the preload was asked. */
async function offering(t: TestContext, saved = [entry]) {
  const f = signedIn(t);
  const seen: { /** Last sent. */ offer: SignInOffer | null } = { offer: null };
  f.shell.on('sign-in-offer', (offer) => (seen.offer = offer));
  let watched = 0;
  f.events.on(LOGIN_FILL.watch, () => watched++);
  const { ticket } = await f.run({ op: 'manage' });
  for (const login of saved) await f.run({ op: 'save', ticket, entry: login });
  await f.run({ op: 'dismiss', ticket });
  const report = (step: unknown, from: object = f.sender) =>
    f.scope.electron.ipcMain.listeners(LOGIN_FILL.form)[0](from, step);
  const navigate = () => {
    f.page.emit('did-start-navigation', { isMainFrame: true, isSameDocument: false });
    f.page.emit('did-navigate');
    f.page.emit('did-stop-loading');
  };
  /** The preload's side of a fill, answering for the step it shows. */
  const takes = (step: string, ok = true) =>
    f.events.once(LOGIN_FILL.request, (token) => {
      const claim = f.scope.electron.ipcMain.listeners(LOGIN_FILL.claim)[0](f.sender, token, step);
      claims.push(claim);
      f.reply(token, ok);
    });
  const claims: any[] = [];
  const press = (id = seen.offer!.rows[0].id) => f.run({ op: 'sign-in', token: seen.offer!.token, id });
  const fill = (id?: string) => {
    t.mock.timers.tick(OFFER_SETTLE_MS);
    return press(id);
  };
  return { ...f, seen, report, navigate, takes, claims, press, fill, watches: () => watched };
}

test('a matching page is offered the account by name, and gets nothing until Fill', async (t) => {
  const f = await offering(t);
  assert.equal(f.watches(), 1);
  assert.equal(f.seen.offer, null);
  f.report('password');
  assert.deepEqual(Object.keys(f.seen.offer!.rows[0]).sort(), ['id', 'origin', 'username']);
  assert.equal(JSON.stringify(f.seen.offer).includes(entry.password), false);
  assert.equal(f.scope.layout.offerRow, true);
  f.takes('password');
  assert.deepEqual(await f.fill(), { done: true });
  assert.equal(f.claims[0].password === entry.password, true);
  assert.equal(f.seen.offer, null);
  assert.equal(f.scope.layout.offerRow, false);
  assert.equal(f.service.protected, true);
});

test('a page with no saved login is never asked about its forms', async (t) => {
  const f = await offering(t, [{ ...entry, origin: 'https://other.invalid' }]);
  f.navigate();
  assert.equal(f.watches(), 0);
  f.report('password');
  assert.equal(f.seen.offer, null);
});

test('a subframe, another page or an unknown value cannot raise an offer', async (t) => {
  const f = await offering(t);
  f.report('password', { ...f.sender, senderFrame: {} });
  f.report('password', { sender: {}, senderFrame: {} });
  f.report('anything');
  assert.equal(f.seen.offer, null);
});

test('a login saved for the bare domain fills its www. page as that page', async (t) => {
  const f = await offering(t, [{ ...entry, origin: 'https://example.test' }]);
  f.page.url = 'https://www.example.test/login';
  f.page.mainFrame.origin = 'https://www.example.test';
  f.navigate();
  f.report('password');
  assert.equal(f.seen.offer!.rows[0].origin, 'https://example.test');
  f.takes('password');
  assert.deepEqual(await f.fill(), { done: true });
  assert.equal(f.claims[0].origin, 'https://www.example.test');
});

test('a username step releases no password and pauses nothing, and the same account leads the next step', async (t) => {
  const f = await offering(t, [entry, { ...entry, username: 'Second' }]);
  f.report('username');
  const second = f.seen.offer!.rows[1].id;
  f.takes('username');
  assert.deepEqual(await f.fill(second), { done: true });
  assert.deepEqual(f.claims[0], { origin, username: 'Second' });
  assert.equal(f.service.protected, false);
  assert.equal(f.seen.offer, null);
  f.navigate();
  f.report('password');
  assert.equal(f.seen.offer!.preferred, second);
});

test('a dismissed offer stays away until the page loads again', async (t) => {
  const f = await offering(t);
  f.report('password');
  const { token } = f.seen.offer!;
  assert.deepEqual(await f.run({ op: 'skip', token }), { done: true });
  f.report(null);
  f.report('password');
  assert.equal(f.seen.offer, null);
  assert.equal((await f.run({ op: 'sign-in', token, id: randomUUID() })).error, 'stale');
  f.navigate();
  f.report('password');
  assert.notEqual(f.seen.offer!.token, token);
});

test('a form that refuses leaves the offer up to try again', async (t) => {
  const f = await offering(t);
  f.report('password');
  f.takes('password', false);
  assert.equal((await f.fill()).error, 'target');
  assert.ok(f.seen.offer);
});

test('an offer cannot be used from an unfocused window, and stays through one', async (t) => {
  const f = await offering(t);
  f.report('password');
  f.window.isFocused = () => false;
  f.window.emit('blur');
  assert.ok(f.seen.offer);
  assert.equal((await f.fill()).error, 'unavailable');
});

for (const [name, change] of [
  ['an agent', (f) => f.control.connect({ mode: 'agent' })],
  ['a local client', (f) => f.control.localClient(1)],
  ['a recording', (f) => ((f.scope.recorder.recording = true), f.service.sync())],
  ['signing out', (f) => f.service.reset()],
] as const) {
  test(`${name} takes the offer down`, async (t) => {
    const f = await offering(t);
    f.report('password');
    assert.ok(f.seen.offer);
    change(f as any);
    assert.equal(f.seen.offer, null);
  });
}

test('a locked keychain offers nothing and is asked once a page', async (t) => {
  const f = await offering(t);
  f.store.forget();
  f.safe.isEncryptionAvailable = () => false;
  const reads = t.mock.method(f.store, 'read');
  f.navigate();
  f.service.sync();
  f.service.sync();
  assert.equal(reads.mock.callCount(), 1);
});

test('signing in with a saved login is not followed by an offer to save it', async (t) => {
  const f = await offering(t);
  const prompts: unknown[] = [];
  f.shell.on('personal-login-offer', (list) => prompts.push(list));
  const leave = () => {
    f.page.emit('before-input-event', {}, { key: 'Enter', type: 'keyDown' });
    f.page.url = origin + '/account';
    f.navigate();
    f.page.url = origin + '/login';
    f.navigate();
  };
  f.report('password');
  f.takes('password');
  await f.fill();
  leave();
  assert.equal(prompts.length, 0);
  leave();
  assert.equal(prompts.length, 1);
});

test('a saved password the person had to correct is offered for saving', async (t) => {
  const f = await offering(t);
  const prompts: unknown[] = [];
  f.shell.on('personal-login-offer', (list) => prompts.push(list));
  f.report('password');
  f.takes('password');
  await f.fill();
  f.navigate();
  f.report('password');
  f.page.emit('before-input-event', {}, { key: 'n', type: 'keyDown' });
  f.page.emit('before-input-event', {}, { key: 'Enter', type: 'keyDown' });
  f.page.url = origin + '/account';
  f.navigate();
  assert.equal(prompts.length, 1);
});

test('showing a filled password as text does not raise the offer again', async (t) => {
  const f = await offering(t);
  f.report('password');
  f.takes('password');
  await f.fill();
  f.report('username');
  assert.equal(f.seen.offer, null);
});

test('after a refused password every account is offered again, not only the one that failed', async (t) => {
  const f = await offering(t, [entry, { ...entry, username: 'Second' }]);
  f.report('password');
  f.takes('password');
  await f.fill();
  f.navigate();
  f.report('password');
  assert.equal(f.seen.offer!.preferred, undefined);
});

test('a list opened while a fill is pending keeps working', async (t) => {
  const f = await offering(t);
  f.report('password');
  const pending = f.fill();
  const { ticket } = await f.run({ op: 'manage' });
  assert.ok((await pending).error);
  assert.deepEqual(await f.run({ op: 'dismiss', ticket }), { done: true });
});

test('a shell page that loads again is told the current offer', async (t) => {
  const f = await offering(t);
  f.report('password');
  const { offer } = f.seen;
  f.seen.offer = null;
  f.service.shellLoaded(f.scope);
  assert.deepEqual(f.seen.offer, offer);
});

test('a press as the offer appears was meant for the page it moved, and fills nothing', async (t) => {
  const f = await offering(t);
  f.report('password');
  t.mock.timers.tick(OFFER_SETTLE_MS - 1);
  assert.deepEqual(await f.press(), { error: 'stale' });
  assert.equal(f.claims.length, 0);
  f.report(null);
  f.report('password');
  t.mock.timers.tick(1);
  assert.deepEqual(await f.press(), { error: 'stale' }, 'an offer that comes back starts the wait again');
  f.takes('password');
  assert.deepEqual(await f.fill(), { done: true });
});

test('a refused password corrected without a keystroke, by a pasted one, is offered for saving too', async (t) => {
  const f = await offering(t);
  const prompts: unknown[] = [];
  f.shell.on('personal-login-offer', (list) => prompts.push(list));
  f.report('password');
  f.takes('password');
  await f.fill();
  f.navigate();
  f.report('password');
  f.page.emit('before-input-event', {}, { key: 'Enter', type: 'keyDown' });
  f.page.url = origin + '/account';
  f.navigate();
  assert.equal(prompts.length, 1);
});

test('going back to the username page is a choice again, in case the wrong account was picked', async (t) => {
  const f = await offering(t, [entry, { ...entry, username: 'Second' }]);
  f.report('username');
  const { id } = f.seen.offer!.rows[1];
  f.takes('username');
  await f.fill(id);
  f.navigate();
  f.report('username');
  assert.equal(f.seen.offer!.preferred, undefined);
  f.report('password');
  assert.equal(f.seen.offer!.preferred, id);
});
