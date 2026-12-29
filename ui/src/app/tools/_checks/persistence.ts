/** Round-trip isolated, disposable keys only. Never enumerate an origin’s cookies, files or databases. */
import { bounded } from './bounded';
import { COOKIE_LIFETIME } from './constants';
import { valueOf, UNAVAILABLE, failure } from './read';
import { reading, yesNo } from './reading';
/** Stable cookies keys keep report imports independent of table order. */
export const COOKIES = [
  reading(
    'cookies-enabled',
    'Cookies enabled',
    'state',
    'The browser’s general cookie setting. Site policy can still prevent a write.',
  ),
  reading(
    'cookie-store-api',
    'Cookie Store API',
    'state',
    'Availability of the asynchronous cookie API used for the probe.',
  ),
  reading(
    'change-events',
    'Change events',
    'state',
    'Whether the Cookie Store API reports support for change notifications.',
  ),
  reading('cookie-write', 'Cookie write', 'state', 'Whether setting a short-lived same-site test cookie completed.'),
  reading(
    'cookie-readback',
    'Cookie readback',
    'state',
    'Whether the browser returned the exact value under that random key.',
  ),
  reading(
    'cookie-removal',
    'Cookie removal',
    'state',
    'Whether that specific temporary cookie disappeared after deletion.',
  ),
];

/** A unique name avoids overwriting application data, including concurrent test runs. */
const key = () => 'oya-lab-' + crypto.randomUUID();
/** Restrict the test cookie to this path, expire quickly and remove it on all exit paths. */
async function probeCookie(signal: AbortSignal) {
  const marker = { name: key(), path: '/tools' };
  const cookie = { ...marker, value: 'probe', expires: Date.now() + COOKIE_LIFETIME, sameSite: 'strict' as const };
  const read = await writeAndClean(marker, cookie, signal);
  return ['Completed', read, await removed(marker.name)];
}
/** Even a hanging read ends the temporary cookie's lifetime. */
async function writeAndClean(marker: CookieStoreDeleteOptions, cookie: CookieInit, signal: AbortSignal) {
  try {
    await cookieStore.set(cookie);
    return await bounded(async () => yesNo((await cookieStore.get(cookie.name))?.value === cookie.value), signal);
  } finally {
    await cookieStore.delete(marker);
  }
}
/** Read only the key created during this run. */
async function removed(name: string) {
  try {
    return yesNo(!(await cookieStore.get(name)));
  } catch (error) {
    return failure(error);
  }
}
/** Keep passive observations available when a browser blocks cookie writes. */
export async function cookies(signal: AbortSignal) {
  const enabled = valueOf(() => navigator.cookieEnabled);
  const api = valueOf(() => yesNo(!!window.cookieStore));
  const events = valueOf(() => yesNo('onchange' in window.cookieStore));
  const result = api === 'Yes' ? await bounded(() => probeCookie(signal), signal) : UNAVAILABLE;
  const values = typeof result === 'string' ? [result, result, result] : result;
  return [enabled, api, events, ...values];
}
/** Stable storage keys keep report imports independent of table order. */
export const STORAGE = [
  reading(
    'local-storage',
    'Local storage',
    'state',
    'Write and read a marker in storage scoped to the origin, then immediately remove it.',
  ),
  reading(
    'session-storage',
    'Session storage',
    'state',
    'Write and read a marker in storage scoped to this tab, then remove it.',
  ),
  reading('indexeddb', 'IndexedDB', 'state', 'Presence of a database open method. The test opens no databases.'),
  reading(
    'cache-storage',
    'Cache storage',
    'state',
    'Whether the browser exposes named HTTP cache storage. No caches are opened.',
  ),
  reading(
    'private-file-system',
    'Private file system',
    'state',
    'Availability of a private directory API. No directory is opened.',
  ),
  reading(
    'storage-manager',
    'Storage manager',
    'state',
    'Whether an origin can request a quota estimate. The estimate is not collected.',
  ),
  reading(
    'persistent-mode',
    'Persistent mode',
    'state',
    'Whether this origin already has persistence. The test does not request it.',
  ),
  reading('web-locks', 'Web Locks', 'state', 'Presence of named locks for coordinating writes between contexts.'),
  reading(
    'broadcast-channel',
    'Broadcast channel',
    'state',
    'Whether same-origin tabs can open a message channel. No messages are sent.',
  ),
];

/** A write can fail under quota or policy. Remove only a marker we successfully wrote. */
function roundTrip(store: Storage) {
  const name = key();
  if (store.getItem(name) !== null) return UNAVAILABLE;
  store.setItem(name, 'probe');
  try {
    return yesNo(store.getItem(name) === 'probe');
  } finally {
    store.removeItem(name);
  }
}
/** Pure presence checks never list account data. */
function otherApis() {
  return [
    () => yesNo(typeof indexedDB?.open === 'function'),
    () => yesNo(typeof window.caches?.open === 'function'),
    () => yesNo(typeof navigator.storage?.getDirectory === 'function'),
    () => yesNo(typeof navigator.storage?.estimate === 'function'),
  ].map(valueOf);
}
/** Preserve per-store results even when persistent mode cannot be queried. */
export async function storage(signal: AbortSignal) {
  const local = valueOf(() => roundTrip(window.localStorage));
  const session = valueOf(() => roundTrip(window.sessionStorage));
  const p = await bounded(() => navigator.storage.persisted(), signal);
  const locks = valueOf(() => yesNo(typeof navigator.locks?.request === 'function'));
  const channels = valueOf(() => yesNo(typeof BroadcastChannel === 'function'));
  return [local, session, ...otherApis(), typeof p === 'boolean' ? yesNo(p) : p, locks, channels];
}
