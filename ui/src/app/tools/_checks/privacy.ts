/** Read preference and permission states without requesting access to content or devices. */
import { bounded } from './bounded';
import { valueOf, UNAVAILABLE } from './read';
import { reading, yesNo } from './reading';
import { permission } from './media';
/** Stable permissions keys keep report imports independent of table order. */
export const PERMISSIONS = [
  reading('location', 'Location', 'state', 'Whether this origin could request a position. No location is obtained.'),
  reading('notifications', 'Notifications', 'state', 'Permission to display notifications on this origin.'),
  reading(
    'clipboard-read',
    'Clipboard read',
    'state',
    'Permission query for reading clipboard data. Clipboard data stays untouched.',
  ),
  reading(
    'clipboard-write',
    'Clipboard write',
    'state',
    'Permission query for placing text on the clipboard. Nothing is written.',
  ),
  reading(
    'persistent-storage',
    'Persistent storage',
    'state',
    'Permission to request protection from storage eviction.',
  ),
  reading('screen-wake-lock', 'Screen wake lock', 'state', 'Whether the page can request that the display stay awake.'),
  reading('midi-access', 'MIDI access', 'state', 'Permission for the music device API. Devices are not enumerated.'),
  reading(
    'storage-access',
    'Storage access',
    'state',
    'Permission state for requesting access to unpartitioned storage. Top-level results may differ from embedded sites.',
  ),
];

/** Unknown permission names may reject on browsers that support only a subset. */
const NAMES = [
  'geolocation',
  'notifications',
  'clipboard-read',
  'clipboard-write',
  'persistent-storage',
  'screen-wake-lock',
  'midi',
  'storage-access',
];
/** Bound each request individually so partial results survive a timeout. */
export function permissions(signal: AbortSignal) {
  return Promise.all(NAMES.map((n) => permission(n as PermissionName, signal)));
}
/** Stable privacy keys keep report imports independent of table order. */
export const PRIVACY = [
  reading(
    'global-privacy-control',
    'Global Privacy Control',
    'state',
    'Unavailable means the browser exposed no Global Privacy Control value. It does not imply consent.',
  ),
  reading(
    'do-not-track',
    'Do Not Track',
    'state',
    'A legacy tracking preference. Not set means the browser reports no preference. Unavailable means the value is missing.',
  ),
  reading(
    'secure-context',
    'Secure context',
    'state',
    'Whether the browser treats this page as secure, including trusted local origins.',
  ),
  reading(
    'cross-origin-isolation',
    'Cross-origin isolation',
    'state',
    'Whether the page runs with cross-origin isolation enabled. This depends on server headers.',
  ),
  reading(
    'origin-agent-cluster',
    'Origin agent cluster',
    'state',
    'Whether this page uses an origin-keyed agent cluster for script isolation.',
  ),
  reading(
    'credentialless-frames',
    'Credentialless frames',
    'state',
    'Whether isolated frames without credentials are supported. No frames are opened.',
  ),
  reading(
    'current-storage-access',
    'Current storage access',
    'state',
    'Whether this document currently has storage access. A top-level result cannot establish third-party behavior.',
  ),
];

/** Optional privacy signals vary between engines. */
type Hints = Navigator & { /** Browser preference when supplied. */ globalPrivacyControl?: boolean };
/** Do not read the referring address or any stored content. */
export async function privacy(signal: AbortSignal) {
  const status = await bounded(() => document.hasStorageAccess(), signal);
  const access = typeof status === 'boolean' ? yesNo(status) : status;
  return [...privacyFlags().map(valueOf), access ?? UNAVAILABLE];
}
/** A null legacy signal explicitly indicates the absence of a preference. */
function doNotTrack() {
  const preference = navigator.doNotTrack;
  return preference === null ? 'Not set' : preference;
}
/** Avoid treating an omitted signal as an explicit negative. */
function privacyFlags() {
  return [
    () => (navigator as Hints).globalPrivacyControl,
    doNotTrack,
    () => window.isSecureContext,
    () => window.crossOriginIsolated,
    () => window.originAgentCluster,
    () => yesNo('credentialless' in HTMLIFrameElement.prototype),
  ];
}
