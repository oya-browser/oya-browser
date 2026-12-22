/**
 * The few Stripe calls billing makes, by plain fetch: the SDK would be a
 * dependency for four endpoints. Also checks a webhook's signature, which is
 * what proves an event came from Stripe.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { HttpError } from '../../platform/errors.ts';
import { Status } from '../../platform/http-status.ts';
import { MS_PER_SECOND, OUTBOUND_TIMEOUT_MS } from '../../platform/constants.ts';
import { STRIPE_API, STRIPE_VERSION, WEBHOOK_TOLERANCE_S } from './constants.ts';

/** The statuses with which Stripe refuses what a call asks. */
const REFUSED = new Set<number>([Status.BAD_REQUEST, Status.PAYMENT_REQUIRED, Status.NOT_FOUND]);

/** Stripe, as far as the services use it. */
export type Stripe = {
  /** Posts `params` to `path` and answers the parsed body; with `once`, a repeat of the same post does nothing more. */
  post(path: string, params?: Record<string, unknown>, once?: string): Promise<any>;
  /** Reads `path` with `query` and answers the parsed body. */
  get(path: string, query?: Record<string, unknown>, signal?: AbortSignal): Promise<any>;
};

/** Stripe's form encoding: nested objects and arrays as `a[b][0]=v`. */
export function formEncode(params: Record<string, unknown>, prefix = '', out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null) continue;
    const name = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === 'object') formEncode(v as Record<string, unknown>, name, out);
    else out.append(name, String(v));
  }
  return out;
}

/** A client for the key `key()` names, calling through `fetchFn` (a fake in tests). */
export function stripeClient(key: () => string, fetchFn: typeof fetch = fetch): Stripe {
  return {
    post: (path, params = {}, once) => call(fetchFn, key(), path, params, { once }),
    get: (path, query = {}, signal) => call(fetchFn, key(), `${path}?${formEncode(query)}`, null, { signal }),
  };
}

/** What a call may add: the caller's own deadline, and Stripe's idempotency key. */
type CallOptions = {
  /** Ends the call early. */
  signal?: AbortSignal;
  /** Stripe answers a repeat under the same key with the first answer, for at least a day. */
  once?: string;
};

/** The headers of a call: its key, the API version, and the idempotency key when it has one. */
const headersOf = (key: string, once?: string) => ({
  ...{ authorization: `Bearer ${key}`, 'stripe-version': STRIPE_VERSION },
  ...(once ? { 'idempotency-key': once } : {}),
});

/** The shared network timeout, and the caller's own deadline when it has one. */
const deadline = (signal?: AbortSignal) =>
  AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(OUTBOUND_TIMEOUT_MS)]);

/** The request for one call: authorized with the key and pinned to the API version. */
const request = (key: string, params: Record<string, unknown> | null, options: CallOptions) => ({
  method: params ? 'POST' : 'GET',
  headers: headersOf(key, options.once),
  body: params ? formEncode(params) : undefined,
  signal: deadline(options.signal),
});

/** Stripe errors retain the upstream explanation without coupling request cancellation to callers. */
async function responseBody(res: Response) {
  const body: any = await res.json().catch(() => ({}));
  if (!res.ok) throw refusal(res.status, body?.error?.message);
  return body;
}

/** Stripe's refusal as our 502. Its own status is the cause, which no answer to a caller carries. */
function refusal(status: number, message?: string) {
  const error = new HttpError(Status.BAD_GATEWAY, `Stripe: ${message || status}`);
  return Object.defineProperty(error, 'cause', { value: status });
}

/** Whether Stripe refused a call for what it asked, so asking the same again is refused again; not a timeout, a limit or a bad key. */
export const refusedForGood = (error: Error) => REFUSED.has(Number(error.cause));

/** One call uses the caller's deadline in addition to the shared network timeout. */
async function call(
  fetchFn: typeof fetch,
  key: string,
  path: string,
  params: Record<string, unknown> | null,
  options: CallOptions,
) {
  return responseBody(await fetchFn(`${STRIPE_API}${path}`, request(key, params, options)));
}

/** The timestamp and v1 signatures of a `Stripe-Signature` header. */
function parseHeader(header: string) {
  const t = Number(/(?:^|,)t=(\d+)/.exec(header)?.[1]);
  const signatures = [...header.matchAll(/(?:^|,)v1=([0-9a-f]+)/g)].map((m) => Buffer.from(m[1], 'hex'));
  return { t, signatures };
}

/** Whether `raw` was signed by Stripe with `secret`, recently enough not to be a replay. */
export function verifySignature(raw: Buffer | string, header: string, secret: string, nowMs = Date.now()) {
  if (typeof raw !== 'string' && !Buffer.isBuffer(raw)) return false;
  const { t, signatures } = parseHeader(String(header || ''));
  if (!secret || !t || Math.abs(nowMs / MS_PER_SECOND - t) > WEBHOOK_TOLERANCE_S) return false;
  const expected = createHmac('sha256', secret).update(`${t}.`).update(raw).digest();
  return signatures.some((s) => s.length === expected.length && timingSafeEqual(s, expected));
}
