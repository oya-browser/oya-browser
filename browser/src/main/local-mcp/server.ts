/**
 * Oya's MCP port on this computer: Claude Code, Codex and other agents connect
 * to http://127.0.0.1:<port>/mcp with a bearer token and drive the browser with
 * the agent loop's own commands. Each session is its own agent (lane), so it
 * works in its own tab; Human Mode pauses it as it pauses every agent.
 *
 * Only this machine can reach it, every request needs the token or a verified Keel process, and a request
 * from a web page (it carries an Origin) or for another host name is refused, so
 * a site cannot drive the browser through it. An app that cannot be handed the token signs in for
 * it (oauth.ts), which asks the person in Oya's own window.
 */
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import type { AppServices } from '../app/services.ts';
import { measure, type LocalReason } from './measurement.ts';
import type { McpActivity } from './usage.ts';
import { answer } from './protocol.ts';
import { inLane } from '../control/agent-tab.ts';
import { PasswordLockError } from '../control/control-state.ts';
import type { LocalResult } from '../connection/commands.ts';
import { KeelChallenges, keelVerifier } from './keel.ts';
import { ensureToken } from './token.ts';
import { readBody, type Reply } from './http.ts';
import { LocalOAuth } from './oauth.ts';
import { CHALLENGE } from './oauth-metadata.ts';
import * as C from './constants.ts';
import { releaseViewport, releaseAllViewports } from '../actions/viewport.ts';

/**
 * What the port uses: the command runner, control, agent tabs, Electron for the token's keychain,
 * and the app's dialog and window for the sign-in's consent.
 */
type Deps = Pick<AppServices, 'commands' | 'control' | 'electron' | 'agentTab' | 'localReporting'> &
  Partial<Pick<AppServices, 'deepLinks' | 'shell'>>;

/** The MCP port. */
export class LocalMcp {
  /** The services it drives. */
  private readonly deps: Deps;
  /** The listening server, once started. */
  private server: http.Server | null = null;
  /** The bearer token agents send. */
  private secret = '';
  /** Whether this process holds the port; a port another program holds must never be handed the token. */
  private bound = false;

  /** Check the actual socket peer, independently of the caller’s headers. */
  private readonly challenges = new KeelChallenges();
  /** Both steps verify the live peer, including on a reused connection. */
  private readonly verifyKeel: ReturnType<typeof keelVerifier>;
  /** Sign-in for apps that cannot be handed the token. Its dialog is read when asked: the window comes later. */
  private readonly oauth = new LocalOAuth({
    token: () => this.token,
    ask: (options) => this.deps.deepLinks!.ask(options),
    show: () => this.deps.shell?.window?.show(),
  });

  /** `deps` is the main-process services. */
  constructor(deps: Deps, verifyKeel = keelVerifier()) {
    this.verifyKeel = verifyKeel;
    this.deps = deps;
  }

  /** The address agents are configured with. */
  get url(): string {
    return `http://${C.MCP_HOST}:${C.MCP_PORT}${C.MCP_PATH}`;
  }

  /** The token agents are configured with; empty unless this process is the one listening. */
  get token(): string {
    return this.bound ? this.secret : '';
  }

  /** Starts listening; a port already in use is reported, not fatal. */
  start(): Promise<void> {
    this.secret = ensureToken(this.deps);
    this.server = http.createServer((req, res) => void this.serve(req, res));
    return new Promise((resolve) => {
      this.server!.once('error', (e) => (console.warn('[oya] MCP port unavailable:', e.message), resolve()));
      this.server!.listen(C.MCP_PORT, C.MCP_HOST, () => ((this.bound = true), resolve()));
    });
  }

  /** Stops listening. */
  stop(): void {
    releaseAllViewports();
    this.server?.close();
    this.server = null;
    this.bound = false;
  }

  /** Answers one request; nothing it throws escapes into the main process. */
  private async serve(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const reply = await this.reply(req).catch(() => ({ status: C.Status.BAD_REQUEST }) as Reply);
    res.writeHead(reply.status, { 'Content-Type': 'application/json', ...reply.headers });
    if (reply.initialized)
      res.once('finish', () => {
        void this.deps.localReporting?.connected();
      });
    res.end(reply.text ?? (reply.body ? JSON.stringify(reply.body) : undefined));
  }

  /** Refuses a web page or another host name before anything else, then answers the sign-in or the MCP endpoint. */
  private async reply(req: IncomingMessage): Promise<Reply> {
    if (foreign(req)) return { status: C.Status.FORBIDDEN };
    return (await this.oauth.answer(req)) ?? this.mcp(req);
  }

  /** Checks that the request carries the token, then answers it. A 401 says where to sign in. */
  private async mcp(req: IncomingMessage): Promise<Reply> {
    const refused = await this.refusal(req);
    if (refused) return { status: refused, headers: refused === C.Status.UNAUTHORIZED ? CHALLENGE : undefined };
    if (req.method === 'HEAD' && req.headers.authorization === C.KEEL_SCHEME)
      return { status: C.Status.OK, headers: this.challenges.issue(req.socket) };
    if (req.method === 'DELETE') return this.endSession(req);
    if (req.method !== 'POST') return { status: C.Status.METHOD_NOT_ALLOWED, headers: { Allow: 'POST, DELETE' } };
    return this.rpc(req);
  }

  /** Releases the session's lane and closes tabs it opened when the MCP client ends its session. */
  private endSession(req: IncomingMessage): Reply {
    const given = validSessionId(req);
    if (given) {
      this.deps.localReporting?.activity?.end(given);
      releaseViewport(`mcp-${given}`);
      inLane(`mcp-${given}`, () => this.deps.agentTab?.release());
    }
    return { status: C.Status.OK };
  }

  /** The status that refuses this request, or 0 when it may go on. */
  private async refusal(req: IncomingMessage): Promise<number> {
    if (new URL(req.url || '/', 'http://local').pathname !== C.MCP_PATH) return C.Status.NOT_FOUND;
    if (req.headers.authorization === C.KEEL_SCHEME) return this.keelRefusal(req);
    return this.authorized(req.headers.authorization) ? 0 : C.Status.UNAUTHORIZED;
  }

  /** A prequeued command cannot answer a challenge issued after signed peer verification. */
  private async keelRefusal(req: IncomingMessage): Promise<number> {
    if (req.method !== 'HEAD' && !this.challenges.consume(req.socket, req.headers[C.KEEL_CHALLENGE]))
      return C.Status.UNAUTHORIZED;
    const verified = await this.verifyKeel(req.socket);
    if (verified === 'busy') return C.Status.UNAVAILABLE;
    return verified && this.bound ? 0 : C.Status.UNAUTHORIZED;
  }

  /** Whether the request carries this port's token. */
  private authorized(header: string | undefined): boolean {
    const given = Buffer.from(String(header ?? '').replace(/^Bearer\s+/i, ''));
    const expected = Buffer.from(this.secret);
    return given.length === expected.length && timingSafeEqual(given, expected);
  }

  /** Reads one JSON-RPC message and answers it as the session's agent. */
  private async rpc(req: IncomingMessage): Promise<Reply> {
    const body = await readBody(req, C.MCP_MAX_BODY_BYTES);
    if (body === null) return { status: C.Status.PAYLOAD_TOO_LARGE };
    const message = parse(body);
    const session = sessionOf(req, message);
    const result = await this.measured(session, message);
    const headers = { 'Mcp-Session-Id': session };
    if (!result) return { status: C.Status.ACCEPTED, headers };
    return { status: C.Status.OK, body: result, headers, initialized: initialized(message, result) };
  }

  /** Resolve exactly once for normal, refused, timed-out and thrown tool results. */
  private async measured(session: string, message: unknown) {
    const finish = measure(this.deps.localReporting?.activity, session, message);
    let marks: [McpActivity['outcome']?, LocalReason?] = [];
    const mark: Marker = (...args) => (marks = args);
    const task = answer(message, (action, params) => this.run(session, action, params, mark));
    const done = (result: object | null) => finish?.(result, ...marks);
    void task.then(done, () => done(null));
    return task;
  }

  /** Runs one browser command as session `session`'s agent, after control lets automation in. */
  private async run(session: string, action: string, params: Record<string, unknown>, mark: Marker) {
    const finish = await this.deps.control.beginLocalCommand().catch((e: Error) => e);
    if (finish instanceof Error) return refused(finish, mark);
    const work = this.deps.commands.runLocal(`local-${randomUUID()}`, `mcp-${session}`, action, params);
    // Control is held until the command really ends, even when the agent stops waiting for it.
    void work.then(finish, finish);
    return withTimeout(work, mark);
  }
}

/** A password lock says what clears it; switching modes clears only a person's hold, so only that refusal advises it. */
function refused(error: Error, mark: Marker): LocalResult {
  if (error instanceof PasswordLockError) {
    mark('refused', 'password_lock');
    return { ok: false, data: null, error: error.message };
  }
  mark('refused');
  return { ok: false, data: null, error: `${error.message}. Switch Oya to OyaAI Mode.` };
}

/** Only request metadata matters for reporting. */
interface InitRequest {
  /** RPC method. */ method?: string;
  /** A notification has no request id. */ id?: unknown;
}
/** Failed and notification requests never count as an initialized connection. */
function initialized(message: unknown, result: object) {
  const request = message as InitRequest;
  return (
    request?.method === 'initialize' &&
    (typeof request.id === 'string' || typeof request.id === 'number') &&
    Object.hasOwn(result, 'result')
  );
}

/** Whether a request comes from a web page (it carries an Origin, an agent never does) or names another host (DNS rebinding). */
function foreign(req: IncomingMessage): boolean {
  return req.headers.origin !== undefined || !isLocalHost(req.headers.host);
}

/** Whether a Host header names this machine's loopback address. */
function isLocalHost(host: string | undefined): boolean {
  return host === `${C.MCP_HOST}:${C.MCP_PORT}` || host === `localhost:${C.MCP_PORT}`;
}

/** Valid Mcp-Session-Id header value, or empty string when missing or malformed. */
function validSessionId(req: IncomingMessage): string {
  const given = String(req.headers['mcp-session-id'] ?? '');
  return /^[A-Za-z0-9-]{1,64}$/.test(given) ? given : '';
}

/** The session a request belongs to: a fresh one on initialize, else the one its header names. */
function sessionOf(req: IncomingMessage, message: unknown): string {
  const given = validSessionId(req);
  const initializing = (message as Partial<Record<'method', unknown>> | null)?.method === 'initialize';
  if (!initializing && given) return given;
  return randomBytes(C.MCP_SESSION_BYTES).toString('hex');
}

/** The body as JSON, or a marker the protocol refuses. */
function parse(body: string): unknown {
  try {
    return JSON.parse(body);
  } catch {
    return { parseError: true };
  }
}

/** Record an early refusal or deadline without inspecting command data. */
type Marker = (outcome: McpActivity['outcome'], reason?: LocalReason) => void;

/** Clear the deadline once the caller has its answer. The underlying command retains control until settled. */
async function withTimeout(work: Promise<LocalResult>, mark: Marker): Promise<LocalResult> {
  const late: LocalResult = { ok: false, data: null, error: 'The browser did not answer in time.' };
  let timer: NodeJS.Timeout;
  const timeout = new Promise<LocalResult>((resolve) => {
    timer = setTimeout(() => resolve(late), C.MCP_CALL_TIMEOUT_MS).unref();
  });
  const result = await Promise.race([work, timeout]).finally(() => clearTimeout(timer));
  return marked(result, late, mark);
}

/** A command completing after the deadline never replaces the observed result. */
function marked(result: LocalResult, late: LocalResult, mark: Marker) {
  if (result === late) mark('timeout');
  const reason = result.waitReason ?? result.captureReason ?? result.tabReason ?? result.loadReason;
  if (result !== late && !result.ok && reason) mark('error', reason);
  return result;
}
