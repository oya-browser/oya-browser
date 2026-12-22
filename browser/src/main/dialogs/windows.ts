/** Isolated browser-owned sheets for human prompts and confirmations on macOS and Windows. */
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import type { BrowserWindow, WebContents, IpcMainEvent } from 'electron';
import type { AppServices } from '../app/services.ts';
import type { NativeDialogInfo, NativeDialogReply } from '../native/index.ts';
import { NATIVE_DIALOG, type DialogPresentation } from '../../shared/native-dialog.ts';
import { dialogPresentation } from './presentation.ts';
import { DIALOG_WINDOW_OPTIONS, DIALOG_WEB_PREFERENCES, DIALOG_LIGHT_BACKGROUND } from './constants.ts';
/** The owning native window is resolved at presentation, including after tab transfer; the shell gives the theme. */
export type SheetDeps = Pick<AppServices, 'electron' | 'appDir' | 'windows'> & Partial<Pick<AppServices, 'shell'>>;
/** Local alias kept so the rest of this file reads as it did. */
type Deps = SheetDeps;
/** What one sheet shows and how its answer is taken: a page's dialog and the app's own questions differ only here. */
export interface SheetClient {
  /** Text-only data the sheet's page reads. */
  view: DialogPresentation;
  /** Whether answers are dropped just after the sheet appears, so a key already held down cannot answer it. */
  armed: boolean;
  /** Gives the action for a well-formed answer, and nothing for anything else the sheet's page might send. */
  parse(args: unknown[]): (() => void) | undefined;
  /** The sheet went away unanswered; `failed` when it never appeared (missing file, timeout, crashed page). */
  closed(failed: boolean): void;
}
/** Every sheet gets a private ephemeral session with no website cookies, network or permissions. */
function makeWindow(deps: Deps, parent: BrowserWindow | undefined, file: string, dark: boolean): BrowserWindow {
  const webPreferences = sheetPreferences(deps, file);
  const backgroundColor = dark ? DIALOG_WINDOW_OPTIONS.backgroundColor : DIALOG_LIGHT_BACKGROUND;
  // With no window to sit on, a question stays above the others: buried, it would hold up every later one.
  const placed = { parent, modal: !!parent, alwaysOnTop: !parent };
  const options = { ...DIALOG_WINDOW_OPTIONS, backgroundColor, ...placed, webPreferences };
  return new deps.electron.BrowserWindow(options);
}
/** The window a page's dialog belongs to, wherever its tab lives now. */
function ownerOf(deps: Deps, page: WebContents): BrowserWindow | undefined {
  const window = deps.electron.BrowserWindow.fromWebContents(page) ?? deps.windows?.ownerOfContents(page)?.shell.window;
  return window ?? undefined;
}
/** A height the sheet's page reported, kept within the sheet's limits; anything else leaves the size alone. */
function fitted(height: unknown): number | undefined {
  if (typeof height !== 'number' || !Number.isFinite(height)) return undefined;
  return Math.round(Math.min(NATIVE_DIALOG.MAX_HEIGHT, Math.max(NATIVE_DIALOG.MIN_HEIGHT, height)));
}
/** No site cookies, network, filesystem navigation or permission grants enter the sheet. */
function privateSession(deps: Deps, file: string) {
  const session = deps.electron.session.fromPartition(`oya-dialog-${randomUUID()}`);
  session.setPermissionRequestHandler((_wc, _permission, reply) => reply(false));
  session.setPermissionCheckHandler(() => false);
  session.webRequest.onBeforeRequest((details, reply) => reply({ cancel: details.url !== pathToFileURL(file).href }));
  return session;
}
/** Own one sheet's lifecycle; closing on transfer is not a native dialog answer. */
export class Sheet {
  /** Cancel callbacks become no-ops before any UI is destroyed. */
  private live = true;
  /** When the complete sheet was revealed; unset until then. */
  private shownAt?: number;
  /** The dedicated native sheet. */
  private readonly window: BrowserWindow;
  /** Never keep a renderer blocked indefinitely if browser UI cannot load. */
  private readonly timer: NodeJS.Timeout;
  /** What is shown, and what an answer does; retained only in the browser process. */
  private readonly client: SheetClient;
  /** Wire exact-sender IPC before loading the trusted static asset. */
  constructor(deps: Deps, parent: BrowserWindow | undefined, client: SheetClient) {
    const file = path.join(deps.appDir, 'out/renderer/native-dialog.html');
    this.client = client;
    this.window = makeWindow(deps, parent, file, client.view.dark !== false);
    this.timer = setTimeout(() => this.end(true), NATIVE_DIALOG.LOAD_TIMEOUT_MS);
    this.wire();
    this.window.loadFile(file).catch(() => this.end(true));
  }
  /** Closing a sheet on ownership transfer or page cancellation never decides the page's dialog. */
  close = (): void => {
    this.live = false;
    clearTimeout(this.timer);
    if (!this.window.isDestroyed()) this.window.destroy();
  };
  /** Only the sheet's own main frame can read or answer its specific pending dialog. */
  private wire(): void {
    const wc = this.window.webContents;
    this.events();
    wc.ipc.handle(NATIVE_DIALOG.READ, (event) => {
      if (!this.live || event.senderFrame !== wc.mainFrame) throw Error('Dialog is no longer available');
      return this.client.view;
    });
    wc.ipc.on(NATIVE_DIALOG.ANSWER, (event, ...args) => this.onAnswer(event, args));
  }
  /** Destruction cancels safely; only the fully populated, trusted sheet can request first display. */
  private events(): void {
    const wc = this.window.webContents;
    this.navigation();
    wc.ipc.on(NATIVE_DIALOG.READY, (event, height) => {
      if (event.senderFrame === wc.mainFrame) this.show(height);
    });
    this.window.once('closed', () => this.end(false));
    wc.once('render-process-gone', () => this.end(true));
  }
  /** No untrusted navigation or child window may inherit the private dialog bridge. */
  private navigation(): void {
    const wc = this.window.webContents;
    wc.setWindowOpenHandler(() => ({ action: 'deny' }));
    wc.on('will-navigate', (event) => event.preventDefault());
    wc.on('will-attach-webview', (event) => event.preventDefault());
  }
  /** Invalid messages cannot decide a dialog; an armed sheet also ignores an answer that comes too soon to be meant. */
  private onAnswer(event: IpcMainEvent, args: unknown[]): void {
    if (!this.live || event.senderFrame !== this.window.webContents.mainFrame) return;
    if (this.client.armed && !this.armedNow()) return;
    const settle = this.client.parse(args);
    if (!settle) return;
    // Close before calling back: the page may synchronously open another dialog.
    this.close();
    settle();
  }
  /** An armed sheet takes answers only once it has been on screen long enough for one to be meant. */
  private armedNow(): boolean {
    return this.shownAt !== undefined && Date.now() - this.shownAt >= NATIVE_DIALOG.ARM_MS;
  }
  /** Paint the complete sheet once, at the height its text needs, then focus its keyboard-first default. */
  private show(height: unknown): void {
    if (!this.live) return;
    clearTimeout(this.timer);
    const fit = fitted(height);
    if (fit) this.window.setContentSize(NATIVE_DIALOG.WIDTH, fit);
    this.window.show();
    this.window.focus();
    this.shownAt = Date.now();
  }
  /** The sheet is gone without an answer: it failed only if the person never saw it. */
  private end(failed: boolean): void {
    if (!this.live) return;
    this.close();
    this.client.closed(failed && this.shownAt === undefined);
  }
}
/** A page's alert, confirm or prompt as a sheet: an answer is a yes or no and the prompt's text, nothing else. */
function pageClient(deps: Deps, info: NativeDialogInfo, reply: NativeDialogReply): SheetClient {
  const [dark, view] = [deps.shell?.dark?.(), dialogPresentation(info)];
  const parse = ([accept, text]: unknown[]) =>
    typeof accept === 'boolean' && typeof text === 'string' ? () => reply(accept, text) : undefined;
  return { view: dark === undefined ? view : { ...view, dark }, armed: false, parse, closed: () => reply(false, '') };
}
/** Composition root exposes presentation without leaking the Electron module into decision policy. */
export function dialogPresenter(deps: Deps) {
  return (page: WebContents, info: NativeDialogInfo, reply: NativeDialogReply): (() => void) =>
    new Sheet(deps, ownerOf(deps, page), pageClient(deps, info, reply)).close;
}

/** Keep the bridge path inside the packaged application, never in a requesting site's configuration. */
function sheetPreferences(deps: Deps, file: string) {
  const session = privateSession(deps, file);
  const preload = path.join(deps.appDir, 'out/preload/dialog.js');
  return { ...DIALOG_WEB_PREFERENCES, session, preload };
}
