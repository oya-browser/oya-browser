/** Use the current document's timings and connection estimates without starting another request. */
import { units, sensor, reading } from './reading';
import { attempt, valueOf, UNAVAILABLE } from './read';
import { MS_PLACES } from './constants';
/** Browser connection estimates are optional and vary by engine. */
type Connection = {
  /** Broad connection class. */ effectiveType?: string;
  /** Physical interface category. */ type?: string;
  /** Estimated round trip. */ rtt?: number;
  /** Estimated download capacity. */ downlink?: number;
  /** User's request for fewer bytes. */ saveData?: boolean;
};
/** No addresses, names, referrers or subresource details leave this function. */
const navigation = () => performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
/** Avoid assuming a device uses Wi-Fi when the API is absent. */
const connection = () =>
  (navigator as Navigator & { /** Optional Network Information API. */ connection?: Connection }).connection;
/** Stable network keys keep report imports independent of table order. */
export const NETWORK = [
  sensor(
    'online',
    'Online',
    'state',
    'The browser’s online flag. A local connection does not imply internet access.',
    () => navigator.onLine,
  ),
  sensor(
    'connection-class',
    'Connection class',
    'category',
    'A performance category such as 4g. It need not match the physical connection.',
    () => connection()?.effectiveType,
  ),
  sensor(
    'interface',
    'Interface',
    'category',
    'The connection type, such as Wi-Fi or Ethernet. Many browsers omit this even when they report a speed estimate.',
    () => connection()?.type,
  ),
  sensor(
    'estimated-round-trip',
    'Estimated round trip',
    'ms',
    'Estimated round trip based on previous activity. No ping is sent.',
    () => units(connection()?.rtt, 'ms'),
  ),
  sensor(
    'estimated-downlink',
    'Estimated downlink',
    'Mb/s',
    'Browser estimate of effective bandwidth, often rounded or capped.',
    () => units(connection()?.downlink, 'Mb/s'),
  ),
  sensor(
    'save-data',
    'Save data',
    'state',
    'Whether the browser requests a reduced data payload.',
    () => connection()?.saveData,
  ),
  sensor(
    'document-protocol',
    'Document protocol',
    'protocol',
    'Negotiated protocol for the last full navigation, such as h2.',
    () => navigation()?.nextHopProtocol,
  ),
  sensor(
    'transfer-size',
    'Transfer size',
    'bytes',
    'Document transfer including response headers. A cache hit can report zero.',
    () => units(navigation()?.transferSize, 'bytes'),
  ),
  sensor(
    'encoded-body',
    'Encoded body',
    'bytes',
    'Document body bytes after content encoding, excluding headers.',
    () => units(navigation()?.encodedBodySize, 'bytes'),
  ),
  sensor('decoded-body', 'Decoded body', 'bytes', 'Bytes after decompression, excluding subresources.', () =>
    units(navigation()?.decodedBodySize, 'bytes'),
  ),
];

/** Stable timing keys keep report imports independent of table order. */
export const TIMING = [
  reading(
    'navigation-type',
    'Navigation type',
    'type',
    'How the browser arrived at the last full document, such as reload or back_forward.',
  ),
  reading(
    'redirects',
    'Redirects',
    'count',
    'Exposed redirects before loading the document. Cross-origin hops may be omitted.',
  ),
  reading(
    'redirect-time',
    'Redirect time',
    'ms',
    'Elapsed time across visible redirects. Zero can mean none were exposed.',
  ),
  reading(
    'dns-lookup',
    'DNS lookup',
    'ms',
    'Time spent resolving a host for this navigation. Cached results may show zero.',
  ),
  reading(
    'connection-setup',
    'Connection setup',
    'ms',
    'Time spent establishing the connection, including any TLS work.',
  ),
  reading(
    'tls-handshake',
    'TLS handshake',
    'ms',
    'Time to negotiate TLS. Plain HTTP has no handshake. A reused HTTPS connection can also omit this timing.',
  ),
  reading(
    'server-wait',
    'Server wait',
    'ms',
    'From sending the document request to the first response byte, including network time.',
  ),
  reading('response-download', 'Response download', 'ms', 'Interval from the first to the last response byte.'),
  reading('first-byte', 'First byte', 'ms', 'Time since navigation started until the first response byte arrives.'),
  reading('interactive', 'Interactive', 'ms', 'Time from navigation start until HTML parsing finishes.'),
  reading('dom-ready', 'DOM ready', 'ms', 'Elapsed time through completion of the DOMContentLoaded handlers.'),
  reading(
    'load-complete',
    'Load complete',
    'ms',
    'Time through the end of the window load event. It is unavailable while loading.',
  ),
  reading(
    'load-handlers',
    'Load handlers',
    'ms',
    'Time spent dispatching the load event and its synchronous handlers.',
  ),
];

/** Never treat a missing final milestone as negative latency or instant completion. */
function interval(start: number, end: number, allowZero = false) {
  if ((!allowZero && !end) || end < start) return UNAVAILABLE;
  return units(Number((end - start).toFixed(MS_PLACES)), 'ms');
}
/** Milestones with an origin at the start of navigation. */
function milestones(n: PerformanceNavigationTiming) {
  return [
    () => interval(0, n.responseStart),
    () => interval(0, n.domInteractive),
    () => interval(0, n.domContentLoadedEventEnd),
    () => interval(0, n.loadEventEnd),
    () => interval(n.loadEventStart, n.loadEventEnd),
  ];
}
/** A cached resolution or reused connection can genuinely have no measured duration. */
function phases(n: PerformanceNavigationTiming) {
  return [
    () => interval(n.redirectStart, n.redirectEnd, true),
    () => interval(n.domainLookupStart, n.domainLookupEnd, true),
    () => interval(n.connectStart, n.connectEnd, true),
    () => (n.secureConnectionStart ? interval(n.secureConnectionStart, n.connectEnd) : UNAVAILABLE),
    () => interval(n.requestStart, n.responseStart),
    () => interval(n.responseStart, n.responseEnd),
  ];
}
/** Only the current navigation is considered, even if a document holds other timing entries. */
export function timing() {
  const n = attempt(navigation);
  if (typeof n === 'string') return TIMING.map(() => n);
  return [() => n.type, () => n.redirectCount, ...phases(n), ...milestones(n)].map(valueOf);
}
