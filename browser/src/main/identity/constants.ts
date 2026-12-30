/**
 * The fixed tables a persona's browser identity is built from: Chrome's
 * platforms, brands and client hints, and what a page gets without asking.
 */

/** How one navigator.platform looks: `os` in the UA string, `hints` in navigator.userAgentData. */
export interface PlatformLook {
  /** The parenthesised OS part of the UA string. */
  os: string;
  /** The platform fields of the user-agent metadata. */
  hints: PlatformHints;
}

/** The platform fields of navigator.userAgentData. */
export interface PlatformHints {
  /** The OS name. */
  platform: string;
  /** The OS version. */
  platformVersion: string;
}

/** Chrome version assumed when the session's user agent names none. */
export const FALLBACK_CHROME_VERSION = '134.0.0.0';

/** What each navigator.platform looks like: `os` in the UA string, `hints` in navigator.userAgentData. */
export const PLATFORMS: Readonly<Record<string, PlatformLook>> = {
  Win32: { os: 'Windows NT 10.0; Win64; x64', hints: { platform: 'Windows', platformVersion: '15.0.0' } },
  MacIntel: { os: 'Macintosh; Intel Mac OS X 10_15_7', hints: { platform: 'macOS', platformVersion: '14.6.1' } },
  'Linux x86_64': { os: 'X11; Linux x86_64', hints: { platform: 'Linux', platformVersion: '' } },
};

/** The navigator.platform of this machine, for a browser with no persona yet. */
export const HOST_PLATFORMS: Readonly<Record<string, string>> = { darwin: 'MacIntel', win32: 'Win32' };

/** The platform presented on any other host. */
export const DEFAULT_PLATFORM = 'Linux x86_64';

/** Chromium's GREASE alphabet, versions and brand orders (components/embedder_support/user_agent_utils.cc). */
export const GREASE_CHARS: readonly string[] = [' ', '(', ':', '-', '.', '/', ')', ';', '=', '?', '_'];
/** The versions a GREASE brand takes. */
export const GREASE_VERSIONS: readonly string[] = ['8', '99', '24'];
/** The slots the GREASE, Chromium and Google Chrome brands take, in that order, by `major % 6`. */
export const BRAND_ORDERS: readonly string[] = ['012', '021', '102', '120', '201', '210'];

/** Client-hint headers that are a quoted string, and the metadata field each one says. */
export const QUOTED_HINTS = {
  'sec-ch-ua-full-version': 'fullVersion',
  'sec-ch-ua-platform': 'platform',
  'sec-ch-ua-platform-version': 'platformVersion',
  'sec-ch-ua-arch': 'architecture',
  'sec-ch-ua-bitness': 'bitness',
  'sec-ch-ua-model': 'model',
} as const;

/** Client-hint headers that are a boolean: a desktop browser is neither mobile nor WOW64. */
export const BOOLEAN_HINTS = { 'sec-ch-ua-mobile': '?0', 'sec-ch-ua-wow64': '?0' } as const;

/**
 * Where Chrome puts the first request headers, measured off the wire (tls.peet.ws) on
 * Chrome 153; Electron writes them in its own order, and the hint headers are ours. A
 * navigation leads with the three hints; a fetch or subresource interleaves them with
 * the user agent. Both real Chromes measured start a fetch with sec-ch-ua-platform, and
 * servers read header order before any script runs. Headers not named keep their order.
 */
export const LEADING = {
  navigation: ['sec-ch-ua', 'sec-ch-ua-mobile', 'sec-ch-ua-platform', 'accept-language'],
  subresource: ['sec-ch-ua-platform', 'accept-language', 'sec-ch-ua', 'user-agent', 'sec-ch-ua-mobile'],
} as const satisfies Record<string, readonly string[]>;

/** Resource types Chrome sends as a navigation. */
export const NAVIGATIONS: ReadonlySet<string> = new Set(['mainFrame', 'subFrame']);

/** The hints every secure request carries, in Chrome's order. */
export const ALWAYS: readonly string[] = ['sec-ch-ua', 'sec-ch-ua-mobile', 'sec-ch-ua-platform'];

/** Every hint, in the order Chrome writes them when all are asked for. */
export const HINT_ORDER: readonly string[] = [
  'sec-ch-ua',
  'sec-ch-ua-mobile',
  'sec-ch-ua-full-version',
  'sec-ch-ua-arch',
  'sec-ch-ua-platform',
  'sec-ch-ua-platform-version',
  'sec-ch-ua-model',
  'sec-ch-ua-bitness',
  'sec-ch-ua-wow64',
  'sec-ch-ua-full-version-list',
];

/** Permissions Chrome grants without asking, in Electron's names. */
export const UNASKED: readonly string[] = [
  'fullscreen',
  'pointerLock',
  'keyboardLock',
  'clipboard-sanitized-write',
  'background-sync',
  'sensors',
  // Protected video (Netflix): Chrome plays it without asking, and refusing it fails the player outright.
  'mediaKeySystem',
];

/**
 * Asked, through a persona's own session, where its traffic comes out: any service
 * answering JSON with an IANA `timezone` field (ipinfo.io does). It sees the proxy's
 * exit, or a cloud browser's own address when it has no proxy, which is the address
 * sites see anyway. A desktop with no proxy never asks.
 */
export const EXIT_GEO_URL = process.env.OYA_EXIT_GEO_URL || 'https://ipinfo.io/json';
/**
 * How long each attempt at that answer may take; the list's length is the number of attempts. The
 * first is the longest: it opens the proxy's tunnel, and on a residential exit that alone can pass
 * the 4 s a single attempt used to get, which left the persona's own zone over another city's exit.
 * Both timing out holds a cold session's start for their sum, once.
 */
const EXIT_GEO_FIRST_MS = 6000;
/** A second attempt rides the tunnel the first one opened, so it gets the old allowance. */
const EXIT_GEO_RETRY_MS = 4000;
/** Each attempt's allowance, in order. */
export const EXIT_GEO_DEADLINES_MS = [EXIT_GEO_FIRST_MS, EXIT_GEO_RETRY_MS];
/** The only status whose body is read as an answer: an error page or a rate limit is a failed attempt. */
export const EXIT_GEO_OK = 200;

/** The page a governed browser may always show: it makes no request. */
export const BLANK_PAGE = 'about:blank';
/** The only schemes a governed browser's requests may use. */
export const EGRESS_PROTOCOLS: readonly string[] = ['http:', 'https:', 'ws:', 'wss:'];
