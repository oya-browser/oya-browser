/** A person signed in on a login page: the real vault, control and consent checks over fake native events. */
import type { TestContext } from 'node:test';
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { PersonalLogins } from '../../../src/main/personal-logins/index.ts';
import { DesktopControl } from '../../../src/main/control/control-state.ts';
import { LOGIN_FILL } from '../../../src/shared/personal-logins.ts';
import { fixture } from './passkey-fixture.ts';
import { vaultFixture } from './login-vault.ts';

/** The site every login test signs in to. */
export const origin = 'https://login.invalid';
/** One saved account. */
export const entry = { origin, username: 'Example account', password: randomUUID() };

/** Real window, profile and consent checks over deterministic native events and encrypted scratch storage. */
export function signedIn(t: TestContext) {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout', 'setInterval'] });
  const { owner: scope, deps, contents, details, tab, window } = fixture();
  const { store, safe, root, files } = vaultFixture(t);
  const ipc = new EventEmitter() as any;
  ipc.handle = ipc.on.bind(ipc);
  const shell = new EventEmitter();
  const events = new EventEmitter();
  const page = Object.assign(contents, {
    mainFrame: details.frame,
    url: origin + '/login',
    getURL: () => page.url,
    isLoadingMainFrame: () => false,
    focus: () => {},
  });
  page.mainFrame.origin = origin;
  page.mainFrame.send = (...args) => events.emit(...args);
  tab.protection = 'protected';
  Object.assign(scope, deps, {
    recorder: { recording: false },
    config: { values: { apiKey: randomUUID() } },
    overlays: { names: new Set() },
  });
  Object.assign(scope.shell, { browsingMode: true, alive: () => true, send: shell.emit.bind(shell) });
  Object.assign(scope.persona, { session: () => page.session, active: { id: 'example' } });
  scope.windows.each = (visit) => visit(scope);
  scope.layout = { offerRow: false, syncAgentRow: () => {} };
  scope.electron.ipcMain = ipc;
  scope.agentTab.claimed = () => [];
  const control = new DesktopControl({
    changed: () => {},
    send: () => false,
    automationPaused: () => !!scope.personalLogins?.protected,
  });
  scope.control = control;
  const service = new PersonalLogins(scope, store);
  Object.assign(scope, { personalLogins: service, control, dialogs: { takeNotes: () => null } });
  t.after(() => {
    service.reset();
    control.dispose();
  });
  service.watch(tab);
  page.emit('did-start-navigation', { isMainFrame: true, isSameDocument: false });
  page.emit('did-navigate');
  const run = (cmd: any) => service.run(scope, cmd) as Promise<any>;
  const start = async () => {
    const { ticket } = await run({ op: 'manage' });
    const saved = await run({ op: 'save', ticket, entry });
    const pick = await run({ op: 'pick' });
    const id = saved.rows[0].id;
    const fill = () => run({ op: 'fill', ticket: pick.ticket, id });
    return { pick, saved, id, fill };
  };
  const sender = { sender: page, senderFrame: page.mainFrame };
  const claim = (token: string, event = sender) => ipc.listeners(LOGIN_FILL.claim)[0](event, token);
  const reply = (token: string, ok = true) => ipc.emit(LOGIN_FILL.finished, sender, token, ok);
  return {
    root,
    store,
    files,
    scope,
    window,
    events,
    control,
    page,
    tab,
    safe,
    shell,
    service,
    run,
    start,
    claim,
    reply,
    sender,
  };
}
