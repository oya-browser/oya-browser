/**
 * `oya.personas` (and its alias `oya.profiles`): identities, each one device
 * with its cookie jar and proxy, plus the second factors and site logins
 * stored for them. Built from one group per topic.
 *
 * Every persona id goes into a path through `segment`, which encodes it and
 * refuses one that would change the path, before any request.
 */
import { segment } from '../client.js';
import type {
  Cookie,
  CookieFormat,
  Fingerprint,
  MfaConfig,
  PersonaInfo,
  PersonaPrefs,
  SiteCredentials,
} from '../types/index.js';
import type {
  CloneOptions,
  CookieJar,
  CookiesImported,
  CredentialsSaved,
  FingerprintPreview,
  HttpRef,
  MfaSaved,
  PersonaCreate,
  PersonaList,
  PersonaOptions,
  PersonaUpdate,
  ProxyPin,
  SiteLogins,
} from './shapes.js';

/** Finding, creating and changing personas. */
const identityCalls = (http: HttpRef) => ({
  /** Every persona on this key. */
  list: async (): Promise<PersonaInfo[]> => (await http().request<PersonaList>('GET', '/api/personas')).personas,
  /** One persona. */
  get: async (id: string): Promise<PersonaInfo> => http().request<PersonaInfo>('GET', `/api/personas/${segment(id)}`),
  /**
   * Create an identity. The device, platform, timezone, locale, is chosen
   * here and fixed for its life; `preview()` shows what a choice produces.
   */
  create: async (options: PersonaCreate = {}): Promise<PersonaInfo> =>
    http().request<PersonaInfo>('POST', '/api/personas', options),
  /** Change profile settings, including the guidance Oya adds to this profile’s agent prompts. */
  update: async (id: string, changes: PersonaUpdate): Promise<PersonaInfo> =>
    http().request<PersonaInfo>('PUT', `/api/personas/${segment(id)}`, changes),
  /** A new persona of the same kind of device: same choices, fresh identity, empty jar. */
  clone: async (id: string, options: CloneOptions = {}): Promise<PersonaInfo> =>
    http().request<PersonaInfo>('POST', `/api/personas/${segment(id)}/clone`, options),
});

/** Device choices, proxy pinning and removal. */
const deviceCalls = (http: HttpRef) => ({
  /** The fingerprint these choices would produce. Persists nothing. */
  preview: async (prefs: PersonaPrefs = {}): Promise<Fingerprint> =>
    (await http().request<FingerprintPreview>('POST', '/api/personas/preview', { prefs })).fingerprint,
  /** Platforms, and the timezones and locales each may coherently claim. */
  options: async (): Promise<PersonaOptions> => http().request('GET', '/api/personas/options'),
  /** Pin the persona to one of your proxies, or `null` to let assignment happen at connect. */
  pinProxy: async (id: string, proxyId: string | null) =>
    http().request<ProxyPin>('PUT', `/api/personas/${segment(id)}/proxy`, { proxyId }),
  /** Delete a persona. */
  remove: async (id: string): Promise<void> => {
    await http().request('DELETE', `/api/personas/${segment(id)}`);
  },
});

/** Second factors. */
const mfaCalls = (http: HttpRef) => ({
  /** Store the second factor for this identity. Sealed at rest, never read back. */
  setMfa: async (id: string, config: MfaConfig): Promise<MfaSaved> =>
    http().request('PUT', `/api/personas/${segment(id)}/mfa`, config),
  /** Remove the persona-wide factor, or the one filed against `domain`. */
  clearMfa: async (id: string, domain?: string): Promise<void> => {
    await http().request(
      'DELETE',
      `/api/personas/${segment(id)}/mfa${domain ? `?domain=${encodeURIComponent(domain)}` : ''}`,
    );
  },
});

/** Site logins. */
const loginCalls = (http: HttpRef) => ({
  /**
   * Store a site login for this identity. Sealed at rest, never read back.
   *
   * Signing in once on the desktop and inheriting the cookies is still the
   * better path. This is for portals that expire a session server-side
   * between runs, where an unattended run has nothing else to recover with.
   */
  setCredentials: async (id: string, config: SiteCredentials): Promise<CredentialsSaved> =>
    http().request('PUT', `/api/personas/${segment(id)}/credentials`, config),
  /** Which sites this identity can sign in to. Usernames only. */
  credentials: async (id: string): Promise<SiteLogins> =>
    http().request('GET', `/api/personas/${segment(id)}/credentials`),
  /** Remove the login stored for one site. */
  clearCredentials: async (id: string, domain: string): Promise<void> => {
    await http().request('DELETE', `/api/personas/${segment(id)}/credentials?domain=${encodeURIComponent(domain)}`);
  },
});

/** The jar's path for a persona. */
const jarPath = (id: string) => `/api/pool/cookies?persona=${segment(id)}`;

/** Reading a jar and writing into one: what copying between personas is made of. */
const jarCalls = (http: HttpRef) => ({
  /** Every cookie in the jar; `format: 'playwright'` is ready for `context.addCookies()`. */
  cookies: async (id: string, format: CookieFormat = 'json'): Promise<Cookie[]> =>
    (await http().request<CookieJar>('GET', `${jarPath(id)}&format=${encodeURIComponent(format)}`)).cookies,
  /** Merge cookies into the jar. The persona's browsers pick them up on their next visit to each site. */
  importCookies: async (id: string, list: Cookie[]): Promise<CookiesImported> =>
    http().request<CookiesImported>('PUT', jarPath(id), { cookies: list }),
});

/**
 * The cookie jar: the logins themselves. Sign in once, anywhere, and carry the
 * session to wherever it is needed: another persona, a script, another browser.
 */
const cookieCalls = (http: HttpRef) => ({
  ...jarCalls(http),
  /** Copy every login of persona `from` into persona `to`, which keeps its own device. */
  copyCookies: async (from: string, to: string): Promise<CookiesImported> =>
    jarCalls(http).importCookies(to, await jarCalls(http).cookies(from)),
  /** Forget every cookie in the jar: signs the persona out everywhere. */
  clearCookies: async (id: string): Promise<void> => {
    await http().request('DELETE', jarPath(id));
  },
});

/** Every call that takes a persona id first. */
const idCalls = (http: HttpRef) => ({
  ...identityCalls(http),
  ...deviceCalls(http),
  ...mfaCalls(http),
  ...loginCalls(http),
  ...cookieCalls(http),
});

/** The calls a profile from `use()` carries as methods: the ones about one profile, id first. */
const PROFILE_CALLS = [
  'update',
  'pinProxy',
  'remove',
  'setMfa',
  'clearMfa',
  'setCredentials',
  'credentials',
  'clearCredentials',
  'cookies',
  'importCookies',
  'clearCookies',
] as const;

/** The id-first calls, as built. */
type IdCalls = ReturnType<typeof idCalls>;

/** The same calls with the id already given. */
type Bound<T> = {
  [K in keyof T]: T[K] extends (id: string, ...rest: infer A) => infer R ? (...rest: A) => R : never;
};

/**
 * A profile from `oya.profiles.use(name)`: its details as they were when it was
 * read, whether this call created it, and the calls about it as methods, so a
 * script never carries its id around. Pass it to `oya.browser.start({ profile })`.
 * It is a snapshot: `profile.update()` returns the new details and leaves this object as it was.
 */
export type Profile = PersonaInfo & {
  /** True when this `use()` created the profile; false when it was already there. A typo in a name shows up here. */
  created: boolean;
} & Bound<Pick<IdCalls, (typeof PROFILE_CALLS)[number]>>;

/** Each profile call with this id already given. */
function boundTo(calls: IdCalls, id: string) {
  const call = (verb: (typeof PROFILE_CALLS)[number]) => calls[verb] as (id: string, ...rest: unknown[]) => unknown;
  return Object.fromEntries(PROFILE_CALLS.map((verb) => [verb, (...rest: unknown[]) => call(verb)(id, ...rest)]));
}

/** Finding a profile by name. */
const namedCalls = (http: HttpRef, calls: IdCalls) => ({
  /**
   * Returns the profile with this name, creating it the first time. The same name always
   * gives the same device, so a script names its identity once and never stores an id.
   * Needs a server that has `POST /api/personas/use`; an older one answers 404.
   */
  use: async (name: string): Promise<Profile> => {
    const info = await http().request<PersonaInfo & Pick<Profile, 'created'>>('POST', '/api/personas/use', { name });
    return { ...info, ...boundTo(calls, info.id) } as Profile;
  },
});

/** Builds `oya.personas`. */
export const personaApi = (http: HttpRef) => {
  const calls = idCalls(http);
  return { ...calls, ...namedCalls(http, calls) };
};
