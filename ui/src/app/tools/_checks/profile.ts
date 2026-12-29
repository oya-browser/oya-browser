/** Inspect only browser-reported fields. No high-entropy client hint requests or generated IDs. */
import { LIST_LIMIT } from './constants';
import { UNAVAILABLE } from './read';

/** Read only low-entropy client hints when offered by the current browser. */
type Hints = {
  /** Operating system family. */
  platform?: string;
  /** The browser's mobile presentation preference. */
  mobile?: boolean;
  /** Browser brands and major versions. */
  brands?: { /** Reported brand. */ brand: string; /** Reported version. */ version: string }[];
};

/** Provide a typed view on browsers with User-Agent Client Hints. */
const hints = () => (navigator as Navigator & { /** Optional hints. */ userAgentData?: Hints }).userAgentData;

/** Limit the number of entries before joining the list. */
function brands() {
  const items = hints()?.brands?.slice(0, LIST_LIMIT);
  return items?.map(({ brand, version }) => `${brand} ${version}`).join(', ');
}

/** Preserve false and zero where reported. Each read is isolated at the check boundary. */
export const SIGNALS = {
  'User agent': () => navigator.userAgent,
  Language: () => navigator.language,
  'Language preferences': () => navigator.languages?.slice(0, LIST_LIMIT).join(', '),
  'Time zone': () => Intl.DateTimeFormat().resolvedOptions().timeZone,
  'Screen size': () => (screen.width && screen.height ? `${screen.width} × ${screen.height} CSS px` : UNAVAILABLE),
  'Pixel ratio': () => window.devicePixelRatio,
  WebDriver: () => navigator.webdriver,
  'Browser brands': brands,
  'Platform hint': () => hints()?.platform,
  'Mobile hint': () => hints()?.mobile,
  'Logical processors': () => navigator.hardwareConcurrency,
  'Max touch points': () => navigator.maxTouchPoints,
  'Plugin count': () => navigator.plugins?.length,
};
