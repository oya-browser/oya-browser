/** Native session protection for tabs, frames, popups and every worker, before website execution. */
import { privateSession } from '../native-contexts/index.ts';
import { desktopRuntime } from '../app/runtime.ts';
import type { BrowserWindow, Session } from 'electron';
import { cpus } from 'node:os';
import type { AppServices } from '../app/services.ts';
import { buildInjectionScript, buildStockWorkerScript, buildWorkerScript } from '../../../anonymity/inject.js';
import { StockSwPreload } from './sw-preload.ts';
import { normalizeProxy, type ProxyConfig } from '../../anonymity/proxy.ts';
import { personaIdentity, hintHeaders } from '../identity/identity.ts';
import { ClientHints } from '../identity/client-hints.ts';
import { SIGN_IN_TAKEOVER } from '../shell/takeover-prompt.ts';
import {
  isNativeEngine,
  NativeSessionProtection,
  nativePolicyForPersona,
  nativePolicyForHost,
  type ProtectedSession,
  type PreScriptPolicy,
  type NativePolicy,
} from '../native-policy/index.ts';
import type { TabView } from './types.ts';
import { STOCK_PERSONA } from '../../shared/stock-persona.ts';
/** Services needed to derive one complete immutable session policy. */
type Deps = Pick<
  AppServices,
  | 'persona'
  | 'config'
  | 'world'
  | 'shield'
  | 'tabs'
  | 'dialogs'
  | 'governance'
  | 'nativeBrowsing'
  | 'electron'
  | 'agentTab'
>;
/** A persona's optional outbound proxy. */
interface ProxyProfile {
  /** Explicit persona proxy, superseded by governance. */
  proxy?: ProxyConfig | null;
}
/** Resolve the same normalized outbound proxy used by session networking. */
export function exitProxy(profile: ProxyProfile | null | undefined, governed: ProxyConfig | null | undefined) {
  const proxy = normalizeProxy(governed || profile?.proxy);
  return proxy?.host ? { ...proxy, host: proxy.host } : null;
}
/**
 * The Accept-Language list Chrome sends for a language list: each language, then its base
 * language once its regional tags are done ("en-US" sends "en-US,en"). Electron sends the list as
 * given, and a Chrome user agent with a bare "en-US" is a tell on the commonest desktop setup.
 */
export function headerLanguages(spoken: readonly string[]): string[] {
  const out: string[] = [];
  spoken.forEach((tag, at) => {
    const base = tag.split('-')[0];
    for (const entry of spoken[at + 1]?.split('-')[0] === base ? [tag] : [tag, base]) {
      if (!out.includes(entry)) out.push(entry);
    }
  });
  return out;
}
/**
 * The language list a stock page reports: the computer's own when it leads with the persona's
 * language (the page keeps its native list then, since overriding it failed Cloudflare Turnstile),
 * else the persona's. The header and the workers are given this same list, so a site comparing
 * them with the page finds one answer. They used to say the first language alone.
 */
export const spokenLanguages = (system: readonly string[], persona: readonly string[]): readonly string[] =>
  system.length && system[0] === persona[0] ? system : persona;
/**
 * Whether a persona's time zone follows where its traffic comes out. A proxied persona's does, and
 * so does any cloud browser's: its container's clock is UTC wherever its address is, and a zone
 * that disagrees with the address reads as spoofed. A desktop with no proxy is the person's own
 * machine, whose zone is already the true one. With no persona nothing follows it: the session
 * keeps the host's settings, so asking would be a request whose answer is thrown away.
 */
export const followsExit = (persona: unknown, proxy: unknown, config: Parameters<typeof desktopRuntime>[0]): boolean =>
  !!persona && (!!proxy || !desktopRuntime(config));
/** Native passkeys and consent remain browser-owned; direct unmanaged ICE stays native. */
const NATIVE_INJECTION = {
  noPasskeyDialog: false,
  noRoamingPasskeyDialog: false,
  noPermissionPrompt: true,
  nativeWebRTC: false,
};
/**
 * Stock Electron on macOS answers Touch ID passkeys but has no dialog for a security key or a
 * phone, so such a request hung and blocked every later one on the page. Windows Hello brings its
 * own dialog, and the patched engine its own.
 */
const STOCK_LACKS_ROAMING_PASSKEY_DIALOG = process.platform === 'darwin';
/** The desktop behaviour every session's page source gets. */
type NativeInjection = typeof NATIVE_INJECTION;
/** Host-only startup identity before an authenticated persona is available. */
function initialNativeProfile(session: Session) {
  const locale = Intl.DateTimeFormat().resolvedOptions().locale;
  const navigator = {
    platform: personaIdentity(null, session.getUserAgent()).override.platform,
    hardwareConcurrency: cpus().length,
    languages: [locale],
  };
  return { navigator, locale, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone };
}
/**
 * The injection options, and on stock Electron the policy's user-agent metadata: its page says only "Chromium" in
 * navigator.userAgentData (sites such as Webex then treat it as an unsupported browser), so the page source says
 * what Chrome says. The patched engine sets it natively, so its page source never carries it.
 */
interface Injection extends NativeInjection {
  /** What navigator.userAgentData says, on stock Electron only. */
  userAgentMetadata?: NativePolicy['userAgentMetadata'];
  /** Stock Electron only: the tab preload patches child frames' initial documents through this parameter. */
  childFramesParam?: string;
  /** Stock Electron only, which has no worker hook: the page and its workers cover the blob workers they start. */
  coverWorkers?: boolean;
}
/** A profile as far as the language list goes: the sources read the rest untouched. */
interface Spoken {
  /** navigator.* values; only `languages` is replaced. */
  navigator?: object;
}
/** Semantic inputs shared by the document and worker source builders. */
interface NativeSourceInput {
  /** Protected persona, absent before authentication. */
  profile: object | null;
  /** Browser-owned desktop behavior. */
  injection: Injection;
  /** Native engine-consistent user agent. */
  userAgent: string;
  /** What navigator.userAgentData says on the page and in workers (brands, platform, ...). */
  metadata: NativePolicy['userAgentMetadata'];
}
/** Reconnect cache for unchanged semantic script inputs. */
interface ProtectionSources {
  /** Stable serialized identity and desktop policy. */
  key: string;
  /** Exact native sources, including their generated mask keys. */
  scripts: PreScriptPolicy;
}
/**
 * Native and stock source builders. The worker source always carries the user-agent metadata, so a
 * service worker sampled by a detector answers the same Google Chrome its page does whether or not
 * the engine sets userAgentData on workers natively.
 */
function buildNativeSources(input: NativeSourceInput): PreScriptPolicy {
  const { profile, injection, userAgent, metadata } = input;
  const worker = profile
    ? buildWorkerScript(profile, { ...injection, userAgent, userAgentMetadata: metadata })
    : stockWorkerSource(injection, metadata);
  const options = injection.coverWorkers ? { ...injection, workerSource: worker } : injection;
  return { page: buildInjectionScript(profile, options), worker };
}
/** With no persona a stock page still says Google Chrome, so its workers get the brands; the patched engine sets them itself. */
function stockWorkerSource(injection: Injection, metadata: NativePolicy['userAgentMetadata']): string {
  return injection.coverWorkers ? buildStockWorkerScript(metadata, { coverWorkers: true }) : '';
}
/** Install the exact original persona scripts through native engine pre-script hooks. */
export class Protection {
  /** Application-owned policy inputs and surface services. */
  private readonly deps: Deps;
  /** Exact session ownership prevents use of incomplete or changed policies. */
  private readonly sessions = new NativeSessionProtection();
  /** Reuse exact randomized mask sources for identical session policy on reconnect. */
  private readonly sources = new WeakMap<Session, ProtectionSources>();
  /** Remember only the installed regional settings so private clients cannot change the persona. */
  private readonly regions = new WeakMap<Session, Pick<NativePolicy, 'locale' | 'timeZone'>>();
  /** Stock service-worker preload file writer and session registration, reused across configureSession calls. */
  private readonly swPreload: StockSwPreload;
  /** Stock-engine (desktop) sessions and the page source their tab preload runs; it covers blob workers only. */
  private readonly stock = new WeakMap<Session, string>();
  /** Share one owner across all application surfaces. */
  constructor(deps: Deps) {
    this.deps = deps;
    this.swPreload = new StockSwPreload(() => `${this.deps.electron.app.getPath('userData')}/oya-sw-preload`);
  }
  /** The persona retains existing desktop screen, canvas and egress-timezone semantics. */
  private profileForSession(session: Session) {
    const active = this.deps.persona.active;
    if (!active) return initialNativeProfile(session);
    const proxy = exitProxy(active, this.deps.governance.configuration?.proxy);
    const timezone = followsExit(active, proxy, this.deps.config)
      ? this.deps.persona.exitZone || active.timezone
      : Intl.DateTimeFormat().resolvedOptions().timeZone;
    const desktop = desktopRuntime(this.deps.config);
    return { ...active, timezone, ...(desktop ? { screen: null, canvas: { ...active.canvas, noiseSeed: null } } : {}) };
  }
  /** A cold private session can choose a time zone independently of routing. Shared profiles keep their defaults. */
  private startupProfile(session: Session, zone?: string) {
    const profile = this.profileForSession(session);
    return zone && isNativeEngine(session) && privateSession(session) ? { ...profile, timezone: zone } : profile;
  }
  /** Must finish before tab constructors, startup workers or private contexts create renderers. */
  configureSession(session: Session, requestedZone?: string): void {
    this.regions.delete(session);
    const profile = this.startupProfile(session, requestedZone);
    const builder = this.deps.persona.active ? nativePolicyForPersona : nativePolicyForHost;
    const policy = builder(profile, session.getUserAgent());
    const sources = this.sessionSources(session, this.sourceInput(session, policy, profile));
    if (isNativeEngine(session)) this.sessions.configure(session as ProtectedSession, policy, sources);
    else this.configureStock(session, policy, sources);
    this.regions.set(session, Object.freeze({ locale: policy.locale, timeZone: policy.timeZone }));
  }
  /** Revalidate protection before acknowledging any client request for existing settings. */
  sessionRegion(session: Session): Pick<NativePolicy, 'locale' | 'timeZone'> | undefined {
    this.assertSession(session);
    return this.regions.get(session);
  }
  /** Semantic inputs the source builders take: profile, injection, user agent, and the brands. */
  private sourceInput(session: Session, policy: NativePolicy, profile: Spoken): NativeSourceInput {
    return {
      profile: this.deps.persona.active ? this.speaking(session, policy, profile) : null,
      injection: this.injectionFor(session, policy),
      userAgent: policy.userAgent,
      metadata: policy.userAgentMetadata,
    };
  }
  /** The list a stock session's page reports, for its header and its workers. */
  private spoken(policy: NativePolicy): readonly string[] {
    return spokenLanguages(this.deps.electron.app.getPreferredSystemLanguages(), policy.languages);
  }
  /** On stock Electron the sources compare against the list the page reports; the patched engine sets the persona's natively. */
  private speaking(session: Session, policy: NativePolicy, profile: Spoken): object {
    if (isNativeEngine(session)) return profile;
    return { ...profile, navigator: { ...profile.navigator, languages: this.spoken(policy) } };
  }
  /** The session's injection; on stock Electron also the policy's user-agent metadata and the child-frame runner (see Injection). */
  private injectionFor(session: Session, policy: NativePolicy): Injection {
    const injection = this.injection(session);
    if (isNativeEngine(session)) return injection;
    const stock = { userAgentMetadata: policy.userAgentMetadata, childFramesParam: STOCK_PERSONA.FRAME_RUNNER };
    return { ...injection, ...stock, coverWorkers: true };
  }
  /** Unmanaged, unproxied browsers keep native WebRTC; anything with an egress rule masks it. Stock macOS dismisses roaming passkey requests. */
  private injection(session: Session): typeof NATIVE_INJECTION {
    const nativeWebRTC = !this.deps.governance.configuration && !exitProxy(this.deps.persona.active, null);
    const noRoamingPasskeyDialog = STOCK_LACKS_ROAMING_PASSKEY_DIALOG && !isNativeEngine(session);
    return { ...NATIVE_INJECTION, nativeWebRTC, noRoamingPasskeyDialog };
  }
  /**
   * Stock Electron: the user agent through its own API, Chrome's client-hint headers (Electron sends none) through
   * webRequest, the page source through the tab preload, and the worker source through the service-worker preload.
   */
  private configureStock(session: Session, policy: NativePolicy, sources: PreScriptPolicy): void {
    session.setUserAgent(policy.userAgent, headerLanguages(this.spoken(policy)).join(','));
    new ClientHints(hintHeaders(policy.userAgentMetadata)).install(session);
    // Cross-origin iframe renderers read the app-wide fallback, not the session's; one persona per process.
    this.deps.electron.app.userAgentFallback = policy.userAgent;
    this.stock.set(session, sources.page);
    this.swPreload.install(session, sources.worker);
  }
  /** What the tab preload runs in the main world; empty when the engine installs it natively. */
  stockSource(session: Session): string {
    return this.stock.get(session) ?? '';
  }
  /** Build once per semantic identity; randomized masking must not resemble a policy change. */
  private sessionSources(session: Session, input: NativeSourceInput): PreScriptPolicy {
    const { profile, injection, userAgent, metadata } = input;
    const key = JSON.stringify({ profile, injection, userAgent, metadata });
    const cached = this.sources.get(session);
    if (cached?.key === key) return cached.scripts;
    const scripts = buildNativeSources(input);
    this.sources.set(session, { key, scripts });
    return scripts;
  }

  /** Require a completely protected exact partition before creating or exposing a surface. */
  assertSession(session: Session): void {
    if (this.stock.has(session)) return;
    this.sessions.assertConfigured(session as ProtectedSession);
  }
  /** Retain the public method name while all protection is now session-native. */
  async setupTabCDP(view: TabView): Promise<boolean> {
    try {
      this.assertSession(view.webContents.session);
      this.deps.dialogs.watch(view.webContents);
      return !view.webContents.isDestroyed();
    } catch (error) {
      console.error('[anonymity] native tab protection failed:', error);
      return false;
    }
  }
  /** A retry never removes immutable session protection or touches a debugger. */
  resetTabCDP(view: TabView): void {
    if (view.oyaAttempt) view.oyaAttempt.live = false;
    view.oyaConfigured = false;
  }
  /** Popups inherit native protection before their first script; adoption verifies exact ownership. */
  protectPopup(childWindow: BrowserWindow): void {
    try {
      this.assertSession(childWindow.webContents.session);
      this.adoptPopup(childWindow);
    } catch (error) {
      childWindow.destroy();
      console.error('[anonymity] native popup protection failed; closed surface:', error);
    }
  }
  /**
   * A protected popup joins the shield and the dialog watch. Under the agent the person is
   * offered control: only they can answer a passkey or a code, and a fenced window would
   * otherwise sit there unexplained.
   */
  private adoptPopup(childWindow: BrowserWindow): void {
    // ponytail: the popup is the person's when their window shows another tab than the agent's; an opener lookup if that misjudges.
    const own = this.deps.agentTab.scoped() && this.deps.agentTab.humanMay(this.deps.tabs.activeTabId);
    this.deps.shield.adoptPopup(childWindow, own);
    if (!own) void this.deps.shield.takeover.request(SIGN_IN_TAKEOVER);
    this.deps.dialogs.watch(childWindow.webContents);
  }
  /** The analyzer runs only in its native isolated world. */
  async injectScripts(view?: TabView | null, eager = false): Promise<void> {
    if (eager) return;
    view ||= this.deps.tabs.getActiveView();
    if (!view) return;
    await this.deps.world.ensure(view);
  }
}
