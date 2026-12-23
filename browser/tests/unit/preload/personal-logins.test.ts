/** Verify the isolated top-frame handoff against synthetic forms without touching a website. */
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { installPersonalLogins } from '../../../src/preload/personal-logins.ts';
import { LOGIN_FILL } from '../../../src/shared/personal-logins.ts';

const origin = 'https://example.invalid';

/** Isolated globals stand in for one disposable sandboxed document. */
function page(t: TestContext, main = true) {
  const form = {
    method: 'post',
    declared: true,
    target: '',
    acceptCharset: '',
    action: origin + '/login',
    querySelector: () => null,
    hasAttribute: () => form.declared,
  };
  const input = (type: string, left: number) => ({
    form,
    type,
    value: '',
    autocomplete: '',
    isConnected: true,
    readOnly: false,
    matches: () => false,
    checkVisibility: () => true,
    getBoundingClientRect: () => ({ left, top: 0, width: 2, height: 2 }),
    dispatchEvent: (_event: Event) => true,
    focus: () => {},
  });
  const password = input('password', 4),
    username = input('email', 0);
  const inputs = [username, password];
  const overrides: unknown[] = [];
  const document = Object.assign(new EventTarget(), {
    hidden: false,
    characterSet: 'UTF-8',
    querySelector: (_query: string): unknown => null,
    querySelectorAll: (query: string) => (query === 'input' ? inputs : overrides),
    elementFromPoint: (x: number) => (x === 1 ? username : password),
  });
  const window = Object.assign(new EventTarget(), { isSecureContext: true, navigation: new EventTarget() });
  const location = new URL(origin);
  let mutated = () => {};
  const watching = { observing: false };
  /** Lets a test say the page changed. */
  class MutationObserver {
    /** Keeps the callback. */
    constructor(changed: () => void) {
      mutated = changed;
    }
    /** Watching. */
    observe() {
      watching.observing = true;
    }
    /** Stopped. */
    disconnect() {
      watching.observing = false;
    }
  }
  const globals = { window, location, document, MutationObserver };
  Object.assign(globalThis, globals);
  Object.assign(process, { isMainFrame: main });
  t.after(() => {
    for (const name of Object.keys(globals)) Reflect.deleteProperty(globalThis, name);
    Reflect.deleteProperty(process, 'isMainFrame');
  });
  const value = randomUUID();
  const calls: string[] = [];
  const steps: string[] = [];
  const reports: unknown[] = [];
  const done = Promise.withResolvers<boolean>();
  const ipc = Object.assign(new EventEmitter(), {
    invoke: async (channel: string, _token: string, step: string) => {
      calls.push(channel);
      steps.push(step);
      return { origin, password: value, username: 'Account' };
    },
    send: (channel: string, value: unknown, ok: boolean) =>
      channel === LOGIN_FILL.form ? reports.push(value) : done.resolve(ok),
  });
  installPersonalLogins(ipc as any);
  const fill = () => {
    ipc.emit(LOGIN_FILL.request, {}, randomUUID(), origin);
    return done.promise;
  };
  const watch = { steps, reports, mutate: () => mutated(), state: watching };
  return { ...watch, password, username, form, window, location, inputs, document, ipc, fill, value, calls, overrides };
}

test('an iframe never installs a password receiver', (t) => {
  const f = page(t, false);
  assert.equal(f.ipc.listenerCount(LOGIN_FILL.request), 0);
});

test('only a targeted request fills the form and leaving clears the password', async (t) => {
  const f = page(t);
  assert.equal(f.calls.length, 0);
  assert.equal(await f.fill(), true);
  assert.deepEqual(f.calls, [LOGIN_FILL.claim]);
  assert.equal(f.username.value, 'Account');
  assert.equal(f.password.value === f.value, true);
  f.window.dispatchEvent(new Event('pagehide'));
  assert.equal(f.password.value, '');
});

for (const reason of [
  'origin',
  'port',
  'GET',
  'destination',
  'hidden',
  'obscured',
  'signup',
  'passwords',
  'accounts',
  'readonly',
  'insecure',
]) {
  test('the preload declines ' + reason + ' before requesting a password', async (t) => {
    const f = page(t);
    const cases = {
      origin: () => {
        f.location.host = 'sub.example.invalid';
      },
      port: () => {
        f.location.port = '8443';
      },
      GET: () => {
        f.form.method = 'get';
      },
      destination: () => {
        f.form.action = 'https://elsewhere.invalid';
      },
      hidden: () => {
        f.document.hidden = true;
      },
      obscured: () => {
        f.password.checkVisibility = () => false;
      },
      signup: () => {
        f.password.autocomplete = 'new-password';
      },
      passwords: () => f.inputs.push({ ...f.password }),
      accounts: () => f.inputs.push(f.username),
      readonly: () => {
        f.password.readOnly = true;
      },
      insecure: () => {
        f.window.isSecureContext = false;
      },
    };
    cases[reason]();
    assert.equal(await f.fill(), false);
    assert.equal(f.calls.length, 0);
  });
}

test('a field swapped or obscured during username input cannot receive a password', async (t) => {
  const f = page(t);
  f.username.dispatchEvent = () => {
    f.password.checkVisibility = () => false;
    return true;
  };
  assert.equal(await f.fill(), false);
  assert.equal(f.password.value, '');
});

for (const attribute of ['formaction', 'formmethod', 'formtarget']) {
  test('an external submitter with ' + attribute + ' prevents a credential claim', async (t) => {
    const f = page(t);
    f.overrides.push({ form: f.form, [attribute]: attribute === 'formaction' ? 'https://elsewhere.invalid' : 'get' });
    assert.equal(await f.fill(), false);
    assert.equal(f.calls.length, 0);
  });
}

for (const action of ['route', 'form', 'submitter']) {
  test('a changed ' + action + ' during username entry revokes the password fill', async (t) => {
    const f = page(t);
    f.username.dispatchEvent = () => {
      if (action === 'route') f.location.hash = 'other';
      if (action === 'form') f.password.form = f.username.form = { ...f.form };
      if (action === 'submitter') f.overrides.push({ form: f.form, formmethod: 'get' });
      return true;
    };
    assert.equal(await f.fill(), false);
    assert.equal(f.password.value, '');
  });
}

test('a cached document restored after pagehide cannot claim a login', async (t) => {
  const f = page(t);
  f.window.dispatchEvent(new Event('pagehide'));
  assert.equal(await f.fill(), false);
  assert.equal(f.calls.length, 0);
});

/** Leaves only the account box, as a sign-in that asks for the password next does. */
const usernameOnly = (f: ReturnType<typeof page>) => f.inputs.splice(1);

test('a script-driven form with no declared method, and fields in no form at all, are filled', async (t) => {
  const f = page(t);
  Object.assign(f.form, { method: 'get', declared: false });
  assert.equal(await f.fill(), true);
  assert.equal(f.password.value === f.value, true);
  const g = page(t);
  Object.assign(g.username, { form: null });
  Object.assign(g.password, { form: null });
  assert.equal(await g.fill(), true);
});

test('a navigation that would put the filled password in the address is stopped, and others are not', async (t) => {
  const f = page(t);
  Object.assign(f.form, { method: 'get', declared: false });
  await f.fill();
  const goes = (query: Record<string, string>) => {
    const event = new Event('navigate', { cancelable: true });
    Object.assign(event, { destination: { url: `${origin}/in?${new URLSearchParams(query)}` } });
    return f.window.navigation.dispatchEvent(event);
  };
  assert.equal(goes({ u: 'Account', p: f.value }), false);
  assert.equal(goes({ next: '/home' }), true);
});

test('after a fill, a held key cannot send a form with no declared method to another tab or window', async (t) => {
  const f = page(t);
  Object.assign(f.form, { method: 'get', declared: false });
  await f.fill();
  const goes = (type: string, held: object, form: unknown = f.form) => {
    const event = new Event(type, { cancelable: true });
    Object.defineProperty(event, 'target', { value: { closest: () => ({ form }) } });
    return f.window.dispatchEvent(Object.assign(event, held));
  };
  for (const key of ['shiftKey', 'metaKey', 'ctrlKey', 'altKey']) {
    assert.equal(goes('click', { [key]: true }), false);
    assert.equal(goes('keydown', { [key]: true, key: 'Enter' }), false);
  }
  assert.equal(goes('click', {}), true);
  assert.equal(goes('keydown', { key: 'Enter' }), true);
  assert.equal(goes('keydown', { shiftKey: true, key: 'A' }), true);
  assert.equal(goes('click', { metaKey: true }, {}), true);
});

test('a form that posts keeps its modified clicks: its password never goes in the address', async (t) => {
  const f = page(t);
  await f.fill();
  const event = Object.assign(new Event('click', { cancelable: true }), { shiftKey: true });
  Object.defineProperty(event, 'target', { value: { closest: () => ({ form: f.form }) } });
  assert.equal(f.window.dispatchEvent(event), true);
});

for (const [where, change] of [
  ['opens another tab', (f) => (f.form.target = '_blank')],
  ['opens another tab by the page default', (f) => (f.document.querySelector = () => ({ target: '_blank' }))],
  ['is on a page that is not UTF-8', (f) => (f.document.characterSet = 'windows-1252')],
  ['asks for another encoding', (f) => (f.form.acceptCharset = 'iso-8859-1')],
] as [string, (f: ReturnType<typeof page>) => void][]) {
  test(`a form with no declared method that ${where} is not filled, since its address cannot be guarded`, async (t) => {
    const f = page(t);
    Object.assign(f.form, { method: 'get', declared: false });
    change(f);
    assert.equal(await f.fill(), false);
    assert.equal(f.calls.length, 0);
    assert.equal(f.password.value, '');
  });
}

test('a username step asks for the account name only', async (t) => {
  const f = page(t);
  usernameOnly(f);
  f.username.autocomplete = 'username';
  assert.equal(await f.fill(), true);
  assert.deepEqual(f.steps, ['username']);
  assert.equal(f.username.value, 'Account');
  assert.equal(f.password.value, '');
});

test('a lone email box counts as a sign-in only on a sign-in page', async (t) => {
  const f = page(t);
  usernameOnly(f);
  assert.equal(await f.fill(), false);
  const g = page(t);
  usernameOnly(g);
  g.location.pathname = '/login';
  assert.equal(await g.fill(), true);
});

test('nothing is looked for or reported until main asks, and then only the step, on change', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = page(t);
  assert.equal(f.state.observing, false);
  f.ipc.emit(LOGIN_FILL.watch, {});
  t.mock.timers.tick(300);
  assert.deepEqual(f.reports, ['password']);
  f.mutate();
  t.mock.timers.tick(300);
  assert.equal(f.reports.length, 1);
  f.inputs.length = 0;
  f.mutate();
  f.mutate();
  t.mock.timers.tick(300);
  assert.deepEqual(f.reports, ['password', null]);
  f.window.dispatchEvent(new Event('pagehide'));
  assert.equal(f.state.observing, false);
});
