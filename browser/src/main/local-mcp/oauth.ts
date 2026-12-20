/**
 * Sign-in on the MCP port, for an app that cannot be handed the token in a config file (an Orca
 * plugin's manifest is public and takes no headers). The app registers, opens /authorize in the
 * person's browser, and Oya asks in its own window; on Connect the app exchanges a single-use code
 * for the same token Connect writes into other agents' configs. Standard MCP authorization:
 * RFC 9728 and RFC 8414 metadata, RFC 7591 registration, a code with S256 PKCE.
 *
 * The caller (server.ts) has already refused web pages (an Origin) and other host names, so a site
 * can neither register nor exchange a code; and /authorize asks nobody unless the client id is one
 * this port signed and no web page sent the browser there. Return addresses are loopback only, matched exactly. `resource` and `scope` are
 * ignored: there is one resource and one token.
 */
import type { IncomingMessage } from 'node:http';
import * as C from './constants.ts';
import { readBody, type Reply } from './http.ts';
import { OAuthConsent, type ConsentDeps } from './oauth-consent.ts';
import * as M from './oauth-metadata.ts';
import { OAuthCodes, clientOf, register, type Grant } from './oauth-store.ts';

/** What the sign-in needs: the consent's dialog, and the port's token (empty while the port is not this process's). */
export interface OAuthDeps extends ConsentDeps {
  /** The bearer token a successful sign-in is given. */
  token(): string;
}

/** One endpoint's answer. */
type Route = (req: IncomingMessage, query: URLSearchParams) => Promise<Reply> | Reply;

/** Nothing here may be cached: a code and the token pass through. */
const NO_STORE = { 'Cache-Control': 'no-store' };

/** A JSON answer. */
const json = (status: number, body: object): Reply => ({ status, body, headers: NO_STORE });

/** An OAuth error answer (RFC 6749 §5.2). */
const refused = (error: string): Reply => json(C.Status.BAD_REQUEST, { error });

/** A page for the browser tab when sending it back to the app is not safe. It never repeats the request. */
const page = (text: string): Reply => ({
  status: C.Status.BAD_REQUEST,
  text,
  headers: { ...NO_STORE, 'Content-Type': 'text/plain; charset=utf-8' },
});

/** What the tab reads when the client id is not one this port issued. */
const UNREGISTERED =
  'Oya Browser refused this request: the app is not registered. Start the sign-in again from the app.';
/** What the tab reads when the return address is not one the app registered. */
const BAD_RETURN = 'Oya Browser refused this request: the return address is not on this computer.';
/** What the tab reads when the request lacks its code response type or S256 challenge. */
const INCOMPLETE = 'Oya Browser refused this request: it is incomplete. Start the sign-in again from the app.';
/** What the tab reads while a dialog is up, or for a while after an answer. */
const NOT_NOW =
  'Oya Browser is not taking connection requests right now. Wait a few minutes, then start the sign-in again from the app.';

/** What the tab reads when a web page, not the person's own app, sent it here. */
const FROM_A_PAGE =
  'Oya Browser refused this request: it did not come from an app on this computer. Start the sign-in again from the app.';

/**
 * Whether a web page sent the browser here. A GET carries no Origin, so a site that learned a
 * client id (they are not secret) could otherwise raise the dialog, and a Cancel would keep the
 * real app out for minutes. A link the app itself opens arrives as `none`.
 */
const fromAPage = (req: IncomingMessage): boolean => (req.headers['sec-fetch-site'] ?? 'none') !== 'none';

/** An S256 challenge: 32 bytes, base64url. */
const CHALLENGE = /^[A-Za-z0-9_-]{43}$/;

/** Whether an authorize request asks for a code with an S256 challenge, each parameter once. */
function complete(query: URLSearchParams): boolean {
  const once = new Set(query.keys()).size === [...query.keys()].length;
  const pkce = query.get('code_challenge_method') === 'S256' && CHALLENGE.test(query.get('code_challenge') ?? '');
  const state = (query.get('state') ?? '').length <= C.OAUTH_MAX_URI_LENGTH;
  return once && pkce && state && query.get('response_type') === 'code';
}

/** Sends the tab back to the app's own page with `params`, and its `state` so it can tell the answer is its own. */
function back(redirect: string, state: string | null, params: Record<string, string>): Reply {
  const to = new URL(redirect);
  for (const [key, value] of Object.entries({ ...params, ...(state ? { state } : {}) }))
    to.searchParams.set(key, value);
  return { status: C.Status.FOUND, headers: { ...NO_STORE, Location: to.href } };
}

/** A registration body as JSON, or null. */
function parseBody(body: string | null): unknown {
  try {
    return JSON.parse(body ?? '');
  } catch {
    return null;
  }
}

/** The port's sign-in endpoints. */
export class LocalOAuth {
  /** The codes waiting to be exchanged. */
  private readonly codes = new OAuthCodes();
  /** The person's answer. */
  private readonly consent: OAuthConsent;
  /** The port's token and the app's dialog. */
  private readonly deps: OAuthDeps;
  /** Every endpoint, by method and path. */
  private readonly routes: Readonly<Record<string, Route>> = {
    [`GET ${M.RESOURCE_PATH}`]: () => json(C.Status.OK, M.RESOURCE),
    [`GET ${M.RESOURCE_PATH}${C.MCP_PATH}`]: () => json(C.Status.OK, M.RESOURCE),
    [`GET ${M.AUTH_SERVER_PATH}`]: () => json(C.Status.OK, M.AUTH_SERVER),
    [`POST ${M.REGISTER_PATH}`]: (req) => this.register(req),
    [`GET ${M.AUTHORIZE_PATH}`]: (req, query) => (fromAPage(req) ? page(FROM_A_PAGE) : this.authorize(query)),
    [`POST ${M.TOKEN_PATH}`]: (req) => this.exchange(req),
  };

  /** `deps` is the port's token and the app's dialog and window. */
  constructor(deps: OAuthDeps) {
    this.deps = deps;
    this.consent = new OAuthConsent(deps);
  }

  /** Answers a sign-in request, or null when the request is for something else. */
  async answer(req: IncomingMessage): Promise<Reply | null> {
    const url = new URL(req.url || '/', M.ORIGIN);
    const route = `${req.method} ${url.pathname}`;
    return Object.hasOwn(this.routes, route) ? this.routes[route](req, url.searchParams) : null;
  }

  /** Registers an app whose return addresses are all on this computer. */
  private async register(req: IncomingMessage): Promise<Reply> {
    const client = register(parseBody(await readBody(req, C.OAUTH_MAX_BODY_BYTES)), this.deps.token());
    return client ? json(C.Status.CREATED, client) : refused('invalid_client_metadata');
  }

  /** Asks the person, then sends the tab back with a code or their refusal. A request that fails a check asks nobody. */
  private async authorize(query: URLSearchParams): Promise<Reply> {
    const [id, redirect] = [query.get('client_id') ?? '', query.get('redirect_uri') ?? ''];
    const client = clientOf(id, this.deps.token());
    if (!client) return page(UNREGISTERED);
    if (!client.redirects.includes(redirect)) return page(BAD_RETURN);
    if (!complete(query)) return page(INCOMPLETE);
    const answer = await this.consent.request(client.name);
    if (answer === 'busy') return page(NOT_NOW);
    return back(redirect, query.get('state'), this.outcome(answer, { client: id, redirect }, query));
  }

  /** What the app is told: a code on Connect, `access_denied` on Cancel. */
  private outcome(
    answer: string,
    to: Pick<Grant, 'client' | 'redirect'>,
    query: URLSearchParams,
  ): Record<string, string> {
    if (answer !== 'granted') return { error: 'access_denied' };
    return { code: this.codes.mint({ ...to, challenge: query.get('code_challenge') ?? '' }) };
  }

  /** Exchanges a code for the token, once, for the client and return address it was granted to. */
  private async exchange(req: IncomingMessage): Promise<Reply> {
    const form = new URLSearchParams((await readBody(req, C.OAUTH_MAX_BODY_BYTES)) ?? '');
    const field = (name: string) => form.get(name) ?? '';
    if (field('grant_type') !== 'authorization_code') return refused('unsupported_grant_type');
    const claim = { client: field('client_id'), redirect: field('redirect_uri'), verifier: field('code_verifier') };
    const token = this.codes.redeem(field('code'), claim) ? this.deps.token() : '';
    return token ? json(C.Status.OK, { access_token: token, token_type: 'Bearer' }) : refused('invalid_grant');
  }
}
