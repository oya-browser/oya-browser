/** Project playbooks exposed to the trusted shell through existing server APIs. */
import type { AppServices } from '../app/services.ts';
import type { Payload } from '../../shared/ipc.ts';
import type { HandlersOf } from './handle.ts';
import { PlaybookRunner } from '../connection/playbook-run.ts';
import { ServerApi } from '../connection/server-api.ts';
import { importPlaybook, exportPlaybook } from './playbook-files.ts';

/** Services used by the library and current-browser replay. */
type Deps = Pick<AppServices, 'config' | 'socket' | 'shell' | 'electron' | 'control' | 'recorder' | 'chatAbort'>;
/** A required string received from the shell. */
function nameOf(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) throw new Error('Choose a playbook first.');
  return value.trim();
}
/** What an example says to a person who never signed in. */
const SIGN_IN = 'Sign in with Oya to run this example.';
/** What each action says when this browser has no project to call as; the showcase is offered to people who never signed in. */
const OFFLINE: Record<string, string> = { showcase: SIGN_IN, ready: SIGN_IN };
/** Marks the answer to a browser that never signed in. */
const SIGNED_OUT = 'signed_out';
/** What the showcase says while a signed-in browser is between connections, where "sign in" would be wrong. */
const RECONNECTING = 'Oya is reconnecting. Try again in a moment.';
/** What the others say. */
const RECONNECT = 'Reconnect to Oya to open your playbooks.';
/** Library operations, constrained to known routes rather than arbitrary shell HTTP. */
export class PlaybookHandlers {
  /** Services kept in the main process. */
  private readonly deps: Deps;
  /** Authenticated project API. */
  private readonly api: ServerApi;
  /** Background replay ownership and exclusion. */
  private readonly runner: PlaybookRunner;
  /** Fixed command map. */
  private readonly commands: Record<string, (command: Payload) => Promise<unknown>>;
  /** Channels registered behind the shell-only IPC guard. */
  readonly handlers: HandlersOf<'playbooks'> = { playbooks: (_event, command) => this.call(command) };
  /** Builds the allowlisted library operations. */
  constructor(deps: Deps) {
    this.deps = deps;
    this.api = new ServerApi(deps);
    this.runner = new PlaybookRunner(deps);
    this.commands = this.operations();
  }
  /** Rejects unknown commands and reports recoverable API failures to the pane. */
  async call(command: Payload): Promise<Payload> {
    try {
      const action = String(command?.action);
      if (!this.api.canCall()) return this.offline(action);
      if (!Object.hasOwn(this.commands, action)) throw new Error('Unknown playbook action.');
      return (await this.commands[action](command)) as Payload;
    } catch (error) {
      return { error: (error as Error).message };
    }
  }
  /** Why a call cannot go now: no project yet, or a project whose connection is down. */
  private offline(action: string): Payload {
    if (!Object.hasOwn(OFFLINE, action)) return { error: RECONNECT };
    if (this.deps.config.values.apiKey) return { error: RECONNECTING };
    // The code lets the start page offer the sign-in beside the reason, where the reason alone read as a dead button.
    return { error: OFFLINE[action], code: SIGNED_OUT };
  }
  /** Read and write operations all use the current project credential. */
  private operations(): Record<string, (command: Payload) => Promise<unknown>> {
    return {
      list: () => this.api.get('playbooks'),
      rename: (c) => this.api.send('PATCH', this.route(c), { name: nameOf(c.to) }),
      delete: (c) => this.api.send('DELETE', this.route(c)),
      export: (c) => exportPlaybook(this.deps, nameOf(c.name)),
      import: () => importPlaybook(this.deps),
      ...this.runOperations(),
    };
  }
  /** Escape names as one path segment. */
  private route(command: Payload): string {
    return `playbooks/${encodeURIComponent(nameOf(command.name))}`;
  }
  /** Status and human assistance stay within the same project API. */
  private runOperations(): Record<string, (command: Payload) => Promise<unknown>> {
    return {
      run: (c) => this.run(c),
      // The server builds the example's task from its own cases; only its id comes from the shell, and the server allowlists it.
      showcase: (c) => this.runner.start({}, `showcase/${encodeURIComponent(nameOf(c.example))}/runs`),
      // Whether an example could start now: the start page asks before it hands a web example to Ask, so every example answers a signed-out person the same way.
      ready: async () => ({}),
      status: (c) => this.api.get(`runs/${encodeURIComponent(nameOf(c.id))}`),
      respond: (c) => this.respond(c),
    };
  }
  /** Hand back a human hold before telling the waiting run to continue. */
  private async respond(command: Payload): Promise<unknown> {
    const state = this.deps.control.snapshot();
    if (state.mode === 'human' && state.mine) await this.deps.control.change('return');
    return this.api.post(`runs/${encodeURIComponent(nameOf(command.id))}/respond`, { response: command.response });
  }
  /** Starts replay through the same local exclusion gate as Ask and routines. */
  private run(command: Payload): Promise<unknown> {
    const body = { playbook: nameOf(command.name), data: command.values || {}, autoHeal: command.autoHeal !== false };
    return this.runner.start(body);
  }
}
