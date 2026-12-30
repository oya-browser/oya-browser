/**
 * Where a proxied persona's traffic comes out, as a timezone. Sites compare the
 * timezone with where the IP is, and a residential exit moves from session to
 * session, so a persona's fixed zone matched its exit only by luck: Los Angeles
 * over Denver and New York IPs on the browserwars stealth bench. Asked once per
 * session, through that session's proxy, so the answer is the proxy's exit.
 *
 * net.request, not session.fetch: a proxy's auth challenge reaches the app's
 * `login` event only for a tab's requests (src/anonymity/proxy.ts), so a fetch with
 * no tab was refused at the tunnel (ERR_TUNNEL_CONNECTION_FAILED). The request's
 * own `login` event is answered here with the same credentials.
 */
import type { ClientRequest, IncomingMessage, Net, Session } from 'electron';
import { EXIT_GEO_URL, EXIT_GEO_DEADLINES_MS, EXIT_GEO_OK } from './constants.ts';

/** The proxy credentials the exit's challenge is answered with. */
export interface ProxyCredentials {
  /** The proxy user, often carrying the sticky session id. */
  username?: string;
  /** Its password. */
  password?: string;
}

/** Settles a promise with one value. */
type Settle<T> = (value: T) => void;

/** Wraps a settle function so it clears the deadline first. */
type Deadline = <T>(fn: Settle<T>) => Settle<T>;

/** A proxy credential pair or nothing, as the persona carries it. */
type Proxy = ProxyCredentials | null | undefined;

/** What ExitZone needs from Electron. */
export interface ExitZoneDeps {
  /** Electron's net, whose requests can ride a session and answer its proxy. */
  net: Pick<Net, 'request'>;
}

/** The zone a lookup body names, or null; logs when it names none. Asking again would get the same body. */
function zoneOf(body: string): string | null {
  const zone = knownZone(parsed(body)?.timezone);
  if (!zone) console.error('[anonymity] exit timezone lookup gave no zone; keeping the persona zone');
  return zone;
}

/** A lookup's answer, of which only the zone is read. */
interface GeoAnswer {
  /** The exit's IANA timezone, when the service gave one. */
  timezone?: unknown;
}

/** The body as JSON, or null when it is not JSON. */
function parsed(body: string): GeoAnswer | null {
  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}

/** `zone` when this Chromium knows it as a timezone, otherwise null. */
const knownZone = (zone: unknown): string | null =>
  typeof zone === 'string' && Intl.supportedValuesOf('timeZone').includes(zone) ? zone : null;

/** A thrown value's message, or the value itself when it has none. */
const messageOrSelf = (err: unknown): unknown => (err as Error | null)?.message || err;

/** Aborts `req` and rejects once `ms` passes; wraps a settle function so it clears the deadline first. */
function withDeadline(req: ClientRequest, reject: Settle<Error>, ms: number): Deadline {
  const timer = setTimeout(() => (req.abort(), reject(new Error('timed out'))), ms);
  return (fn) => (value) => (clearTimeout(timer), fn(value));
}

/** Answers the request's proxy challenge with the persona's credentials, as the tabs' is answered. */
function answerAuth(req: ClientRequest, proxy: Proxy): void {
  req.on('login', (_authInfo, answer) => answer(proxy?.username, proxy?.password || ''));
}

/** Collects a successful response's body as text; any other status fails, named, so the log says which. */
function readBody(res: IncomingMessage, resolve: Settle<string>, reject: Settle<Error>): void {
  if (res.statusCode !== EXIT_GEO_OK) return reject(new Error(`status ${res.statusCode}`));
  const chunks: Buffer[] = [];
  res.on('data', (chunk) => chunks.push(chunk));
  res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
  res.on('error', reject);
}

/** Looks up proxied personas' exit timezones over Electron's net. */
export class ExitZone {
  /** Electron's net, whose requests can ride a session and answer its proxy. */
  private readonly net: Pick<Net, 'request'>;

  /** `net` is Electron's net module. */
  constructor(deps: ExitZoneDeps) {
    this.net = deps.net;
  }

  /**
   * The exit's IANA timezone, asked through `ses` and its `proxy`; null when every attempt fails or
   * the answer names no zone. A failed attempt is asked again once: the first request through a
   * fresh proxy tunnel is the slow one, and one miss left a persona's zone over another city's exit.
   */
  async timezone(ses: Session, proxy: Proxy, url: string = EXIT_GEO_URL): Promise<string | null> {
    for (const [index, ms] of EXIT_GEO_DEADLINES_MS.entries()) {
      const body = await this.attempt(ses, proxy, url, ms, index + 1);
      if (body !== null) return zoneOf(body);
    }
    console.error('[anonymity] exit timezone lookup failed, keeping the persona zone');
    return null;
  }

  /** One attempt's body, or null after logging why it failed: the reason only, never the address or credentials. */
  private attempt(ses: Session, proxy: Proxy, url: string, ms: number, number: number): Promise<string | null> {
    return this.getThrough(ses, proxy, url, ms).catch((err) => {
      console.error(`[anonymity] exit timezone lookup attempt ${number} failed:`, messageOrSelf(err));
      return null;
    });
  }

  /** The body of a GET through the session, answering its proxy's challenge, within `ms`. */
  private getThrough(ses: Session, proxy: Proxy, url: string, ms: number): Promise<string> {
    return new Promise((resolve, reject) => {
      const req = this.net.request({ url, session: ses, useSessionCookies: false });
      const done = withDeadline(req, reject, ms);
      answerAuth(req, proxy);
      req.on('response', (res) => readBody(res, done(resolve), done(reject)));
      req.on('error', done(reject));
      req.end();
    });
  }
}
