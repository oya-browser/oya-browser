/** The sandboxed top frame accepts one explicit fill. No website API, credential reader or form submission. */
import type { IpcRenderer } from 'electron';
import { LOGIN_FILL, SIGNIN_HOSTS, SIGNIN_ROUTE, type LoginStep } from '../shared/personal-logins.ts';

/** The form must still have the same elements after the round trip to main. */
interface LoginTarget {
  /** A sign-in may ask for the account name first and the password on the next step. */
  step: LoginStep;
  /** A replacement form cannot reuse the same controls and inherit consent. Null for fields in no form. */
  form: HTMLFormElement | null;
  /** Even an in-place history update counts as a new destination. */
  route: string;
  /** Also detect history changes that keep the visible URL unchanged. */
  history: NavigationHistoryEntry | null | undefined;
  /** Only one visible, current password input in the document; none on a username step. */
  password?: HTMLInputElement;
  /** A single visible account field in that same form, when one exists. */
  username?: HTMLInputElement;
}

/** Require the centre of the field to be on screen and unobstructed. */
const HALF = 0.5;
/** A page that keeps redrawing is looked at this often, at most. */
const LOOK_MS = 300;

/** Reject inert, hidden, covered and offscreen controls, including those under a hidden parent. */
function usable(field: HTMLInputElement): boolean {
  if (!field.isConnected || field.readOnly || field.matches(':disabled, [inert] *')) return false;
  if (!field.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
  const { left, top, width, height } = field.getBoundingClientRect();
  return width > 0 && height > 0 && document.elementFromPoint(left + width * HALF, top + height * HALF) === field;
}

/** Submitters can be outside their owner form, including image inputs omitted by form.elements. */
function hasOverrides(form: HTMLFormElement): boolean {
  const controls = document.querySelectorAll<HTMLInputElement | HTMLButtonElement>(
    '[formaction],[formmethod],[formtarget]',
  );
  return Array.from(controls).some((control) => control.form === form);
}

/**
 * Whether keepOutOfAddress would see this form's GET and know the password in it: one sent to another tab raises
 * no event here, and one not written as UTF-8 spells an accented password differently.
 */
function watchable(form: HTMLFormElement): boolean {
  const target = form.target || document.querySelector<HTMLBaseElement>('base[target]')?.target || '_self';
  const charset = form.acceptCharset || document.characterSet;
  return target.toLowerCase() === '_self' && charset.toLowerCase() === 'utf-8';
}

/** A script-driven form often declares no method. An explicit GET would put the password in the address. */
const mayCarry = (form: HTMLFormElement): boolean =>
  form.method === 'post' || (form.method === 'get' && !form.hasAttribute('method') && watchable(form));

/** Never fill cross-origin actions, declared GET forms, or ones a submit button can redirect. */
const safeForm = (form: HTMLFormElement, origin: string): boolean =>
  mayCarry(form) && URL.parse(form.action)?.origin === origin && !hasOverrides(form);

/** Only a visible editable account box can receive a username. */
function accountInput(input: HTMLInputElement): boolean {
  return ['text', 'email', 'tel'].includes(input.type) && usable(input);
}

/** The account field, only when there is no doubt which it is: the only one, or the only one that says so. */
function accountField(fields: HTMLInputElement[]): HTMLInputElement | undefined {
  const [only, ...others] = fields;
  if (!others.length) return only;
  const [named, ...rivals] = fields.filter((field) => field.autocomplete.includes('username'));
  return rivals.length ? undefined : named;
}

/** A page a person came to in order to sign in: elsewhere, a lone email box is a newsletter or a search. */
const signInPage = (): boolean =>
  SIGNIN_ROUTE.test(location.pathname) || SIGNIN_HOSTS.includes(location.hostname.split('.')[0]);

/** What the page was when its fields were found. */
const here = () => ({ route: location.href, history: window.navigation?.currentEntry });

/** One password field and its account field. Signup, reset and code forms are refused, and so is any doubt. */
function passwordStep(inputs: HTMLInputElement[], password: HTMLInputElement): LoginTarget | undefined {
  const { form, autocomplete } = password;
  if (/new-password|one-time-code/.test(autocomplete)) return;
  const group = inputs.filter((input) => input.form === form);
  if (group.filter((input) => input.type === 'password').length > 1) return;
  const accounts = group.filter(accountInput);
  const username = accountField(accounts);
  if ((accounts.length && !username) || username?.autocomplete.includes('one-time-code')) return;
  return { step: 'password', form, password, username, ...here() };
}

/** The account box of a sign-in that asks for the password next. */
function usernameStep(inputs: HTMLInputElement[]): LoginTarget | undefined {
  const username = accountField(inputs.filter(accountInput));
  if (!username || username.autocomplete.includes('one-time-code')) return;
  if (!username.autocomplete.includes('username') && !signInPage()) return;
  return { step: 'username', form: username.form, username, ...here() };
}

/** The top document, on screen, at the address main approved. */
const eligiblePage = (origin: string): boolean =>
  window.isSecureContext && location.origin === origin && location.protocol === 'https:' && !document.hidden;

/** Resolve a unique ordinary sign-in form. A password field in view is never treated as a username step. */
function loginTarget(origin: string): LoginTarget | undefined {
  if (!eligiblePage(origin)) return;
  const inputs = Array.from(document.querySelectorAll('input'));
  const passwords = inputs.filter((input) => input.type === 'password' && usable(input));
  if (passwords.length > 1) return;
  const target = passwords.length ? passwordStep(inputs, passwords[0]) : usernameStep(inputs);
  return target && (!target.form || safeForm(target.form, origin)) ? target : undefined;
}

/** Use the isolated world's native DOM setter. Discard an old value on pagehide, including BFCache. */
function enter(field: HTMLInputElement, value: string): void {
  field.value = value;
  field.dispatchEvent(new Event('input', { bubbles: true }));
  field.dispatchEvent(new Event('change', { bubbles: true }));
}

/** A visible field replacement requires a fresh user selection. */
function sameTarget(target: LoginTarget, origin: string): boolean {
  const current = loginTarget(origin);
  if (!current || current.step !== target.step) return false;
  if (current.form !== target.form || current.route !== target.route) return false;
  if (current.history !== target.history) return false;
  return current.password === target.password && current.username === target.username;
}

/** A navigation, form mutation or loss of visibility during claim cancels the operation. */
async function fillSelected(ipc: IpcRenderer, token: string, origin: string): Promise<boolean> {
  const target = loginTarget(origin);
  if (!target) return false;
  const login = await ipc.invoke(LOGIN_FILL.claim, token, target.step);
  if (login?.origin !== origin || !sameTarget(target, origin)) return false;
  if (target.username) enter(target.username, login.username);
  if (!target.password) return focused(target.username);
  if (!sameTarget(target, origin)) return false;
  return enterPassword(target.password, login.password);
}

/** Leaves the keyboard where Enter signs in. */
function focused(field: HTMLInputElement | undefined): boolean {
  field?.focus();
  return true;
}

/** Clear an authorized field on departure even if an input listener starts navigation. */
function enterPassword(field: HTMLInputElement, value: string): boolean {
  clearOnLeave(field);
  keepOutOfAddress(value);
  if (field.form?.method === 'get') keepInThisTab(field.form);
  enter(field, value);
  return focused(field);
}

/**
 * A form with no declared method is GET unless the site's script takes the submit. When it did not (it failed to
 * load, say), sending it would write the password into the address, history and server logs: stop that navigation.
 * Not a submit listener: form.submit() raises no submit event, and a page can stop one from arriving.
 */
function keepOutOfAddress(value: string): void {
  window.navigation.addEventListener('navigate', (event) => {
    const query = URL.parse(event.destination.url)?.searchParams;
    if (query && [...query.values()].includes(value)) event.preventDefault();
  });
}

/**
 * A held Shift, Cmd, Ctrl or Alt sends a GET form to a new tab, a new window or a download, and none of those raises
 * the event keepOutOfAddress listens for. So that press does nothing; the same press without the key signs in.
 */
function keepInThisTab(form: HTMLFormElement): void {
  const stop = (event: MouseEvent | KeyboardEvent): void => {
    if (!(event.shiftKey || event.metaKey || event.ctrlKey || event.altKey)) return;
    if ('key' in event && event.key !== 'Enter') return;
    const control = (event.target as Element).closest<HTMLInputElement | HTMLButtonElement>('input,button');
    if (control?.form === form) event.preventDefault();
  };
  window.addEventListener('click', stop, true);
  window.addEventListener('keydown', stop, true);
}

/** Retire the filled secret even when the browser retains the old document. */
function clearOnLeave(field: HTMLInputElement): void {
  window.addEventListener(
    'pagehide',
    () => {
      field.value = '';
    },
    { once: true, capture: true },
  );
}

/** Tells main which step the page shows, and nothing else, each time that changes. */
function reporter(ipc: IpcRenderer): () => void {
  let last: LoginStep | null = null;
  return () => {
    if (document.hidden) return;
    const step = loginTarget(location.origin)?.step ?? null;
    if (step !== last) ipc.send(LOGIN_FILL.form, step);
    last = step;
  };
}

/** Runs `look` soon, once, however many times it is asked for meanwhile. */
function throttled(look: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return () => {
    timer ??= setTimeout(() => {
      timer = undefined;
      look();
    }, LOOK_MS);
  };
}

/**
 * Follows the page's sign-in form from the isolated world, writing nothing the page could see. "Show password"
 * changes a field's type and nothing else. Focus is watched too: a step revealed by styling alone adds no elements, but sites put the cursor in it.
 */
function watchForms(ipc: IpcRenderer): void {
  const look = throttled(reporter(ipc));
  const observer = new MutationObserver(look);
  observer.observe(document, { childList: true, subtree: true, attributeFilter: ['type'] });
  document.addEventListener('focusin', look, true);
  document.addEventListener('visibilitychange', look);
  window.addEventListener('pagehide', () => observer.disconnect(), { once: true });
  look();
}

/** Only main can send these channels. Subframes and non-web documents have no listener. */
export function installPersonalLogins(ipc: IpcRenderer): void {
  if (!process.isMainFrame || location.protocol !== 'https:') return;
  // A prior document restored from back/forward cache may still have automation listeners.
  let departed = false;
  window.addEventListener('pagehide', () => void (departed = true), { once: true, capture: true });
  ipc.once(LOGIN_FILL.watch, () => departed || watchForms(ipc));
  ipc.on(LOGIN_FILL.request, (_event, token: string, origin: string) => {
    if (departed) return ipc.send(LOGIN_FILL.finished, token, false);
    void answer(ipc, token, origin);
  });
}

/** Fills if it still can, and always says whether it did. */
async function answer(ipc: IpcRenderer, token: string, origin: string): Promise<void> {
  const filled = await fillSelected(ipc, token, origin).catch(() => false);
  ipc.send(LOGIN_FILL.finished, token, filled);
}
