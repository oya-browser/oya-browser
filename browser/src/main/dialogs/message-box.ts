/**
 * The app's own questions (Electron's message boxes) drawn on Oya's themed sheet instead of the system alert.
 * It takes and answers exactly what `dialog.showMessageBox` does, so every caller keeps its wording, its default
 * and its handling; the system alert remains only as the fallback when the sheet cannot be shown.
 */
import type { BrowserWindow, MessageBoxOptions, MessageBoxReturnValue } from 'electron';
import type { DialogPresentation } from '../../shared/native-dialog.ts';
import { Sheet, type SheetDeps } from './windows.ts';

/** The system alert, with or without a window to attach to. */
type Native = (window: BrowserWindow | undefined, options: MessageBoxOptions) => Promise<MessageBoxReturnValue>;
/** Electron's two ways of calling: with a parent window first, or with the options alone. */
type MessageBox = (
  first: BrowserWindow | MessageBoxOptions,
  second?: MessageBoxOptions,
) => Promise<MessageBoxReturnValue>;

/** What the system alert promises, which a failed sheet falls back to. */
type Fallback = Promise<MessageBoxReturnValue>;
/** Settles the asker's promise, with an answer or with the fallback's. */
type Settle = (value: MessageBoxReturnValue | Fallback) => void;

/** Labels Electron itself treats as the way out when the asker names none. */
const WAY_OUT = /^(cancel|no)$/i;
/** A message longer than this, with nothing under it, is shown as body text and not as the heading. */
const TITLE_CHARS = 160;
/** The key questions with no parent window queue under. */
const NO_PARENT = {};

/** Whether a caller's button index names a real button: Electron passes -1 for a web page's own alert. */
const within = (index: number | undefined, buttons: string[]) =>
  index !== undefined && Number.isInteger(index) && index >= 0 && index < buttons.length;

/** What Escape answers: the asker's own choice, else a button that says so, else the first, as Electron does. */
function cancelIndex(options: MessageBoxOptions, buttons: string[]): number {
  if (within(options.cancelId, buttons)) return options.cancelId!;
  return Math.max(
    0,
    buttons.findIndex((label) => WAY_OUT.test(label)),
  );
}

/** The heading and the text under it. A web page's alert arrives as one message: a long one is body text that scrolls. */
function words(options: MessageBoxOptions) {
  const long = !options.detail && options.message.length > TITLE_CHARS;
  return long ? { title: '', message: options.message } : { title: options.message, message: options.detail ?? '' };
}

/** A yes-or-no question has two choices. */
const PAIR = 2;

/** The sheet for one question: text only. Of two choices the lime one goes ahead, while focus stays on the asker's default. */
export function boxView(options: MessageBoxOptions, dark: boolean): DialogPresentation {
  const buttons = options.buttons?.length ? [...options.buttons] : ['OK'];
  const [focus, cancel] = [within(options.defaultId, buttons) ? options.defaultId! : 0, cancelIndex(options, buttons)];
  const primary = buttons.length === PAIR ? 1 - cancel : focus;
  const kind = options.type === 'warning' || options.type === 'error' ? options.type : '';
  const [checkbox, checked] = [options.checkboxLabel ?? '', !!options.checkboxChecked];
  const box = { buttons, primary, focus, cancel, kind, checkbox, checked } as const;
  const text = { origin: '', ...words(options) };
  return { ...text, prompt: false, value: '', accept: '', cancel: '', dark, box };
}

/** The sheet's answer, trusted only as far as it goes: a choice that exists, and a tick that is a boolean. */
function choice(count: number, [index, checked]: unknown[]): MessageBoxReturnValue | undefined {
  if (!Number.isInteger(index) || (index as number) < 0 || (index as number) >= count) return undefined;
  return typeof checked === 'boolean' ? { response: index as number, checkboxChecked: checked } : undefined;
}

/** The sheet's side of one question: its answer when well formed, and what closing it unanswered means. */
function client(view: DialogPresentation, out: MessageBoxReturnValue, settle: Settle, fallback: () => Fallback) {
  const parse = (args: unknown[]) => {
    const answer = choice(view.box!.buttons.length, args);
    return answer && (() => settle(answer));
  };
  // A sheet that never appeared must not swallow the question: an error still has to reach the person.
  return { view, armed: true, parse, closed: (failed: boolean) => settle(failed ? fallback() : out) };
}

/** The window to attach to, unless it has closed: checked when asked and again when the question's turn comes. */
const alive = (window: BrowserWindow | undefined) => (window && !window.isDestroyed() ? window : undefined);

/** One question, ready to show: where, what, and the answer that means "not now". */
interface Asked {
  /** What a sheet is built from. */ deps: SheetDeps;
  /** The system alert, for when the sheet cannot be shown. */ native: Native;
  /** The window it sits on, if any. */ parent: BrowserWindow | undefined;
  /** The question as its caller asked it. */ options: MessageBoxOptions;
  /** The question as the sheet shows it. */ view: DialogPresentation;
  /** The way out. */ out: MessageBoxReturnValue;
}

/** Opens the sheet for a question; withdrawing the question closes it and answers the way out. */
function open(asked: Asked, settle: Settle, settled: AbortSignal): void {
  const { deps, native, parent, options, view, out } = asked;
  const sheet = new Sheet(
    deps,
    parent,
    client(view, out, settle, () => native(parent, options)),
  );
  options.signal?.addEventListener('abort', () => (sheet.close(), settle(out)), { signal: settled });
}

/** Settles a question once; a sheet that cannot even be made falls back to the system alert too. */
function present(asked: Asked, resolve: Settle): void {
  // Settling stops listening for a withdrawal: an app-lifetime signal must not keep every answered sheet alive.
  const stop = new AbortController();
  const settle: Settle = (value) => (stop.abort(), resolve(value));
  try {
    open(asked, settle, stop.signal);
  } catch {
    settle(asked.native(asked.parent, asked.options));
  }
}

/** Shows one question and settles once: with the choice, with the way out, or with the system alert's answer. */
function ask(deps: SheetDeps, native: Native, window: BrowserWindow | undefined, options: MessageBoxOptions) {
  const [view, parent] = [boxView(options, deps.shell?.dark?.() ?? true), alive(window)];
  const out = { response: view.box!.cancel, checkboxChecked: !!options.checkboxChecked };
  if (options.signal?.aborted) return Promise.resolve(out);
  return new Promise<MessageBoxReturnValue>((resolve) =>
    present({ deps, native, parent, options, view, out }, resolve),
  );
}

/** Resolves when the asker withdraws the question, so one still waiting its turn does not wait for the sheet ahead. */
function withdrawn(signal: AbortSignal | undefined): Promise<void> {
  return new Promise((resolve) => signal?.addEventListener('abort', () => resolve(), { once: true }));
}

/** Electron's two call shapes as one: the window to attach to, if it is still there, and the question. */
function arranged(first: BrowserWindow | MessageBoxOptions, second?: MessageBoxOptions) {
  const [window, options] = second ? [first as BrowserWindow, second] : [undefined, first as MessageBoxOptions];
  return { parent: alive(window), options };
}

/** The questions waiting on each window, as the promise the next one waits for. */
type Tails = WeakMap<object, Promise<unknown>>;

/** Gives a question its turn after those ahead of it for the same window, unless it is withdrawn first. */
function queued(tails: Tails, key: object, signal: AbortSignal | undefined, show: () => Fallback): Fallback {
  const before = tails.get(key) ?? Promise.resolve();
  const next = Promise.race([before, withdrawn(signal)]).then(show);
  // A question that failed outright must not take the later ones down with it, and one withdrawn early
  // still leaves the sheet ahead of it in their way.
  const quiet = next.catch(() => {});
  tails.set(
    key,
    before.then(() => quiet),
  );
  return next;
}

/**
 * A stand-in for `dialog.showMessageBox`. Questions for the same window are shown one after another, so a second
 * never covers the first.
 */
export function themedMessageBox(deps: SheetDeps, native: Native): MessageBox {
  const tails: Tails = new WeakMap();
  return (first, second) => {
    const { parent, options } = arranged(first, second);
    return queued(tails, parent ?? NO_PARENT, options.signal, () => ask(deps, native, parent, options));
  };
}

/** Puts the themed sheet in place of Electron's message box for every caller at once, keeping the original as the fallback. */
export function installMessageBox(deps: SheetDeps): void {
  const { dialog } = deps.electron;
  const original = dialog.showMessageBox.bind(dialog) as MessageBox;
  const native: Native = (window, options) => (window ? original(window, options) : original(options));
  dialog.showMessageBox = themedMessageBox(deps, native) as typeof dialog.showMessageBox;
}
