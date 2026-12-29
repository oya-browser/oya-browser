/** IPC: overlays over the page, the dev panel, and the shell's own preferences. */
import { DefaultBrowser } from '../app/default-browser.ts';
import { desktopRuntime } from '../app/runtime.ts';
import type { AppServices } from '../app/services.ts';
import type { Payload } from '../../shared/ipc.ts';
import type { HandlersOf } from './handle.ts';
import { FORMATS, DEFAULT_FORMAT } from '../../page/render.ts';
import { THEMES } from './constants.ts';

/** The services the shell handlers use. */
type Deps = Pick<
  AppServices,
  'overlays' | 'layout' | 'config' | 'shell' | 'electron' | 'notifications' | 'privacyAtLaunch' | 'windows'
>;

/** The channels this group answers. */
type Channel =
  | 'list-notifications'
  | 'read-notifications'
  | 'dismiss-notification'
  | 'make-default-browser'
  | 'backdrop-ready'
  | 'show-overlay'
  | 'hide-overlay'
  | 'toggle-dev-panel'
  | 'resize-dev-panel'
  | 'get-ui-preferences'
  | 'save-ui-preferences';

/** Defaults for a shell that has never saved an appearance choice. */
const DEFAULTS = { theme: 'system', pageFormat: DEFAULT_FORMAT, pageFormats: FORMATS };

/** Each preference the shell may save, and the values it accepts. */
const PREFERENCES: Readonly<Record<string, readonly unknown[]>> = {
  theme: THEMES,
  pageFormat: FORMATS,
  importOffered: [true],
};

/** The shell's overlays, panel and preferences, as it asks for them. */
export class ShellPageHandlers {
  /** Channel → handler. */
  readonly handlers: HandlersOf<Channel> = {
    'list-notifications': () => this.deps.notifications.list(),
    'read-notifications': (_e, ids) => this.deps.notifications.read(ids),
    'dismiss-notification': (_e, id) => this.deps.notifications.dismiss(id),
    'make-default-browser': () => new DefaultBrowser(this.deps).request(),
    'backdrop-ready': (_e, token) => this.deps.overlays.backdropReady(token),
    'show-overlay': (_e, name) => this.deps.overlays.show(name),
    'hide-overlay': (_e, name) => this.deps.overlays.hide(name),
    'toggle-dev-panel': (_e, reducedMotion) => this.deps.layout.toggle(reducedMotion),
    'resize-dev-panel': (_e, width) => this.deps.layout.resize(width),
    'get-ui-preferences': () => this.preferences(),
    'save-ui-preferences': (_e, preferences) => this.savePreferences(preferences),
  };
  /** The main-process services. */
  private readonly deps: Deps;

  /** `deps` is the main-process services (see src/main/main.ts). */
  constructor(deps: Deps) {
    this.deps = deps;
  }

  /** The shell's appearance settings, the page formats and the platform. */
  private preferences(): Payload {
    return {
      ...DEFAULTS,
      ...this.deps.config.values.ui,
      privacyAtLaunch: desktopRuntime(this.deps.config) ? this.deps.privacyAtLaunch : undefined,
      platform: process.platform,
      systemDark: this.deps.electron.nativeTheme.shouldUseDarkColors,
    };
  }

  /** Keep the confirmed write separate from appearance updates that repaint immediately. */
  private savePreferences(preferences: Payload | null): boolean {
    if (!preferences || typeof preferences !== 'object' || Array.isArray(preferences)) return false;
    return Object.hasOwn(preferences, 'globalPrivacyControl')
      ? this.savePrivacy(preferences)
      : this.saveAppearance(preferences);
  }

  /** Saves the theme and page format the shell chose, ignoring anything else. */
  private saveAppearance(preferences: Payload): boolean {
    const ui = { ...this.deps.config.values.ui };
    for (const [key, allowed] of Object.entries(PREFERENCES))
      if (allowed.includes(preferences[key])) ui[key] = preferences[key];
    this.deps.config.values.ui = ui;
    this.deps.config.save();
    this.deps.shell.repaint();
    return true;
  }

  /** This choice must persist before acknowledging it, and must never reconnect a workspace. */
  private savePrivacy(preferences: Payload): boolean {
    const { config, privacyAtLaunch, windows } = this.deps;
    const value = preferences.globalPrivacyControl;
    if (typeof value !== 'boolean' || Object.keys(preferences).length !== 1) return false;
    if (privacyAtLaunch === undefined || !desktopRuntime(config) || !config.saveGlobalPrivacyControl(value))
      return false;
    windows?.each(({ shell }) => shell.send('privacy-preference', value));
    return true;
  }
}
