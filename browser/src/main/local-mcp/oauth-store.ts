/**
 * What the port's sign-in remembers: which apps registered, and the codes waiting to be exchanged.
 *
 * A registration is not stored. The client id is the app's own name and return addresses, signed
 * with the port's token, so it survives a restart of Oya and no caller can fill a table with them.
 * Codes are kept in memory: one is minted only after a person's click, lives a minute, and is
 * spent by its first use, right or wrong.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import * as C from './constants.ts';

/** An app as it registered itself. Nothing here is verified. */
export interface Client {
  /** The name it gave. */
  name: string;
  /** The return addresses it may be sent back to, all on this computer. */
  redirects: string[];
}

/** The loopback hosts a return address may name. `localhost` is left out: it can resolve elsewhere (RFC 8252 §8.3). */
const LOOPBACK = ['127.0.0.1', '[::1]'];

/** Whether `uri` returns to a program on this computer, so a code can never be sent to another machine. */
export function loopbackRedirect(uri: unknown): uri is string {
  if (typeof uri !== 'string' || uri.length > C.OAUTH_MAX_URI_LENGTH || uri.includes('#')) return false;
  const url = URL.parse(uri);
  return !!url && url.protocol === 'http:' && LOOPBACK.includes(url.hostname) && !url.username && !url.password;
}

/** Whether two strings are equal, compared without telling how much of them matched. */
function same(a: string, b: string): boolean {
  const [left, right] = [Buffer.from(a), Buffer.from(b)];
  return left.length === right.length && timingSafeEqual(left, right);
}

/** The signature that makes a client id this port's own. */
const sign = (payload: string, key: string): string =>
  createHmac('sha256', key).update(`oauth-client:${payload}`).digest('base64url');

/** The return addresses in a registration, or null unless there are a few and every one is loopback. */
function redirectsOf(uris: unknown): string[] | null {
  const ok = Array.isArray(uris) && uris.length > 0 && uris.length <= C.OAUTH_MAX_REDIRECTS;
  return ok && uris.every(loopbackRedirect) ? uris : null;
}

/** Registers an app (RFC 7591): the answer it keeps, or null when its return addresses are refused. */
export function register(metadata: unknown, key: string): object | null {
  const given = (metadata ?? {}) as Record<string, unknown>;
  const redirects = redirectsOf(given.redirect_uris);
  if (!key || !redirects) return null;
  const name = typeof given.client_name === 'string' ? given.client_name.slice(0, C.OAUTH_NAME_MAX) : '';
  const payload = Buffer.from(JSON.stringify({ name, redirects })).toString('base64url');
  const granted = { grant_types: ['authorization_code'], response_types: ['code'], token_endpoint_auth_method: 'none' };
  return { client_id: `${payload}.${sign(payload, key)}`, client_name: name, redirect_uris: redirects, ...granted };
}

/** The app a client id names, or null when this port did not issue it. */
export function clientOf(id: string, key: string): Client | null {
  const [payload, mac = ''] = id.split('.');
  if (!key || !same(mac, sign(payload, key))) return null;
  return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Client;
}

/** What a code was granted for. */
export interface Grant {
  /** The client id that asked. */
  client: string;
  /** The return address the code was sent to. */
  redirect: string;
  /** The S256 challenge the exchange must answer. */
  challenge: string;
}

/** A grant waiting for its exchange. */
interface Pending extends Grant {
  /** When the code stops being good. */
  expires: number;
}

/** What an exchange presents: the same client and return address, and the verifier behind the challenge. */
export interface Claim {
  /** The client id exchanging the code. */
  client: string;
  /** The return address it was sent to. */
  redirect: string;
  /** The PKCE verifier. */
  verifier: string;
}

/** A PKCE verifier as RFC 7636 allows it. */
const VERIFIER = /^[A-Za-z0-9._~-]{43,128}$/;

/** Whether `verifier` is the secret behind `challenge` (S256). */
const proves = (verifier: string, challenge: string): boolean =>
  VERIFIER.test(verifier) && same(createHash('sha256').update(verifier).digest('base64url'), challenge);

/** The sign-in codes waiting to be exchanged. */
export class OAuthCodes {
  /** Each code's grant and when it stops being good. */
  private readonly pending = new Map<string, Pending>();

  /** A new single-use code for `grant`. */
  mint(grant: Grant): string {
    for (const [code, { expires }] of this.pending) if (Date.now() >= expires) this.pending.delete(code);
    const code = randomBytes(C.OAUTH_CODE_BYTES).toString('base64url');
    this.pending.set(code, { ...grant, expires: Date.now() + C.OAUTH_CODE_TTL_MS });
    return code;
  }

  /** Spends `code`, and says whether `claim` earned the token. A wrong claim spends it too. */
  redeem(code: string, claim: Claim): boolean {
    const grant = this.pending.get(code);
    this.pending.delete(code);
    if (!grant || Date.now() >= grant.expires) return false;
    return (
      grant.client === claim.client && grant.redirect === claim.redirect && proves(claim.verifier, grant.challenge)
    );
  }
}
