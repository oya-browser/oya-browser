/** Keep just the information needed to retire a Playground allocation after an interrupted request. */
import { Oya, OyaError } from '@oya-ai/browser';
import { apiOrigin } from '@/lib/api';
import { Status } from '@/lib/http-status';
import { PLAYGROUND_PROFILE, PLAYGROUND_PROFILE_CAP } from './constants';

/** A project-owned browser or the nonce that the server used to allocate it. */
interface Receipt {
  /** Known before waiting for readiness. */ id: string;
  /** Persisted before admission. */ nonce: string;
  /** On recovery, verify the profile name against the nonce before using this id. */ temporary?: string;
  /** No browser can be running before admission or after a confirmed stop. */ profileOnly?: boolean;
}

/** Definitive refusals cannot have created a sandbox. */
export const REFUSED = new Set<number>([
  Status.TOO_MANY_REQUESTS,
  Status.CONFLICT,
  Status.BAD_REQUEST,
  Status.FORBIDDEN,
  Status.UNAUTHORIZED,
]);
/** A cleared receipt permits a fresh nonce on the next Play. */
const EMPTY: Receipt = { id: '', nonce: '' };

/** What every Playground browser starts with. */
const LAUNCH = { provider: 'oya-cloud', name: PLAYGROUND_PROFILE } as const;

/** Restore existing project-keyed records without persisting authorization. */
function read(slot: string, fallback: Receipt): Receipt {
  try {
    const data = JSON.parse(sessionStorage.getItem(slot) || 'null');
    return data?.nonce && typeof data.nonce === 'string' && typeof data.id === 'string' ? data : EMPTY;
  } catch {
    return fallback;
  }
}

/** A missing or terminal control record confirms there is no live session to run against. */
async function terminal(sdk: Oya, id: string) {
  try {
    const row = await sdk.control.session(id);
    return row.id === id && row.provider === 'oya-cloud' && ['failed', 'stopped'].includes(row.state);
  } catch (error) {
    if (error instanceof OyaError && error.status === Status.NOT_FOUND) return true;
    throw error;
  }
}

/**
 * The Playground's own profile, made the first time. On the project's default one, a pasted script could ask the
 * agent to sign in with the logins saved there.
 */
async function playgroundProfile(sdk: Oya) {
  const own = (await sdk.personas.list()).find((p) => p.name === PLAYGROUND_PROFILE && !p.isDefault);
  return (own ?? (await sdk.personas.create({ name: PLAYGROUND_PROFILE, maxConcurrent: PLAYGROUND_PROFILE_CAP }))).id;
}

/** The SDK owns launch and teardown; a receipt survives timeouts and page reload. */
export class CloudAllocation {
  /** In-memory fallback when session storage is blocked. */ private record = EMPTY;
  /** Scope the receipt to this dashboard project. */
  constructor(private slot: string) {}

  /** Inspect whether a visit needs recovery without claiming a stale receipt. */
  hasReceipt() {
    return !!(this.record.nonce || read(this.slot, EMPTY).nonce);
  }

  /** Read after acquiring the project slot, since another mount may have finished cleanup. */
  restore() {
    if (!this.record.nonce) this.record = read(this.slot, this.record);
    return !!this.record.nonce;
  }

  /** Preserve the same record in memory if persistence is unavailable. */
  private save(record: Receipt) {
    const previous = this.record;
    this.record = record;
    try {
      if (read(this.slot, previous).nonce !== previous.nonce) return;
      if (record.nonce) sessionStorage.setItem(this.slot, JSON.stringify(record));
      else sessionStorage.removeItem(this.slot);
    } catch {
      /* This owner still releases its allocation. */
    }
  }

  /** Capture only verified cloud allocations, even when the SDK later fails to attach. */
  private async accepted(response: Response) {
    if (REFUSED.has(response.status)) return this.browserClosed();
    if (!response.ok) return;
    const reply = await response.clone().json();
    if (reply.provider === 'oya-cloud' && !reply.reused && typeof reply.id === 'string')
      this.save({ ...this.record, id: reply.id });
  }

  /** Observe start acceptance without altering SDK authentication, timeouts or readiness checks. */
  private transport(signal: AbortSignal): typeof fetch {
    return async (url, init) => {
      const launch = new URL(String(url), apiOrigin()).pathname === '/api/browsers/start';
      const merged = init?.signal ? AbortSignal.any([init.signal, signal]) : signal;
      const response = await fetch(url, launch ? init : { ...init, signal: merged });
      if (launch) await this.accepted(response);
      signal.throwIfAborted();
      return response;
    };
  }

  /** Persist the profile before storing a login, even if Play never reaches browser admission. */
  track(profile: string, nonce: string) {
    if (this.record.nonce) throw Error('Previous launch unconfirmed.');
    this.save({ nonce, id: '', temporary: profile, profileOnly: true });
  }

  /** Keep a profile-only receipt until removal is confirmed, including across reloads. */
  private browserClosed() {
    this.save(this.record.temporary ? { ...this.record, id: '', profileOnly: true } : EMPTY);
  }

  /** Only the owner of a new temporary profile may move it into admission. */
  private admission(temporary?: string) {
    if (this.record.temporary !== temporary || (temporary && !this.record.profileOnly))
      throw Error('Unexpected profile.');
    const nonce = this.record.nonce || crypto.randomUUID();
    this.save({ nonce, id: '', temporary });
    return nonce;
  }

  /** Every normal Play submits a new nonce after prior cleanup is confirmed. */
  async start(key: string, signal: AbortSignal, temporary?: string) {
    const sdk = new Oya({ apiKey: key, baseUrl: apiOrigin(), fetch: this.transport(signal) });
    const profile = temporary ?? (await playgroundProfile(sdk));
    signal.throwIfAborted();
    const nonce = this.admission(temporary);
    const browser = await sdk.browser.start({ ...LAUNCH, profile, idempotencyKey: nonce });
    if (browser.provider !== 'oya-cloud' || browser.reused) throw Error('Unable to verify a fresh cloud browser.');
    this.save({ ...this.record, id: browser.id });
    return browser.id;
  }

  /** Resolve a lost start response by its original project nonce without replaying the launch. */
  private async findId(sdk: Oya) {
    if (this.record.id) return this.record.id;
    const rows = await sdk.control.sessions();
    const match = rows.find(
      (row) => row.provider === 'oya-cloud' && 'idempotencyKey' in row && row.idempotencyKey === this.record.nonce,
    );
    if (match) this.save({ ...this.record, id: match.id });
    return match?.id;
  }

  /** An id from session storage cannot authorize deleting an arbitrary profile. */
  private async verifiedProfile(sdk: Oya) {
    const profile = await sdk.personas.get(this.record.temporary!);
    if (profile.isDefault || profile.id !== this.record.temporary || profile.name !== 'Notes ' + this.record.nonce)
      throw Error('Could not verify the temporary profile.');
    return profile.id;
  }

  /** Resolve an unknown start with its original profile and nonce solely to retire it. */
  private async reconcile(sdk: Oya) {
    const profile = await (this.record.temporary ? this.verifiedProfile(sdk) : playgroundProfile(sdk));
    const browser = await sdk.browser.start({ ...LAUNCH, profile, idempotencyKey: this.record.nonce });
    if (browser.provider !== 'oya-cloud' || browser.reused) throw Error('Unable to verify the recovered browser.');
    this.save({ ...this.record, id: browser.id });
  }

  /** Explicit Play may resume an ordinary admission. Notes must always start independently. */
  async unresolved(key: string, notes: boolean) {
    if (!this.restore() || this.record.id || this.record.profileOnly) return false;
    const sdk = new Oya({ apiKey: key, baseUrl: apiOrigin() });
    if (await this.findId(sdk)) return false;
    if (!this.record.temporary && !notes) return true;
    await this.reconcile(sdk);
    return false;
  }

  /** Persist confirmed shutdown separately so a failed profile deletion never repeats the launch. */
  private async retireBrowser(sdk: Oya) {
    const id = await this.findId(sdk);
    if (!id) throw Error('Waiting for the control plane to confirm the launch.');
    await this.stop(sdk, id);
    this.browserClosed();
  }

  /** A lost delete response can leave a profile already gone. Never remove an unverified profile. */
  private async removeTemporary(sdk: Oya) {
    try {
      await sdk.personas.remove(await this.verifiedProfile(sdk));
    } catch (error) {
      if (!(error instanceof OyaError && error.status === Status.NOT_FOUND)) throw error;
    }
    this.save(EMPTY);
  }

  /** Release the browser before deleting the temporary profile that held its login. */
  async close(key: string) {
    if (!this.record.nonce) return false;
    const sdk = new Oya({ apiKey: key, baseUrl: apiOrigin() });
    if (!this.record.profileOnly) await this.retireBrowser(sdk);
    if (this.record.temporary) await this.removeTemporary(sdk);
    return true;
  }

  /** Some successful stop responses need confirmation from the durable control plane. */
  private async stop(sdk: Oya, id: string) {
    const result = await sdk.control.stop(id).catch(async (error: unknown) => {
      if (error instanceof OyaError && error.status === Status.NOT_FOUND && (await terminal(sdk, id))) return null;
      throw error;
    });
    if (result && !(result.ok && result.sandboxRemoved) && !(await terminal(sdk, id)))
      throw Error(result.error || 'Cloud browser cleanup is still pending.');
  }
}
