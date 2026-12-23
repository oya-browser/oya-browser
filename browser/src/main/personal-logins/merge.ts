/** What an export's rows become: clean logins, counted leftovers, and their merge into the vault. */
import { randomUUID } from 'node:crypto';
import type { ImportSkips } from '../../shared/personal-logins.ts';
import { MAX_PASSWORD, MAX_USERNAME } from './constants.ts';
import { site, type Login } from './entries.ts';
import type { PasswordRow } from './password-file.ts';

/** A login from a file, before it has an id. */
export type Incoming = Omit<Login, 'id'>;

/** An address that names its own scheme, such as an app's `android://`. */
const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;

/** Two rows are the same login when the site and the account name match. */
const keyOf = ({ origin, username }: Pick<Login, 'origin' | 'username'>): string => JSON.stringify([origin, username]);

/** The HTTPS origin of an exported address. Some managers list several, first one first; an old `http://` is upgraded. */
function importedSite(address: string): string | undefined {
  const [first] = address.trim().split(',');
  const url = URL.parse(HAS_SCHEME.test(first) ? first : `https://${first}`);
  if (url?.protocol === 'http:') url.protocol = 'https:';
  return site(url?.href);
}

/** A row as a login, or the first thing it lacks. */
function incoming(row: PasswordRow): Incoming | keyof ImportSkips {
  const origin = importedSite(row.url);
  const username = row.username.trim();
  if (!origin) return 'address';
  if (!username || username.length > MAX_USERNAME) return 'username';
  if (!row.password || row.password.length > MAX_PASSWORD) return 'password';
  return { origin, username, password: row.password };
}

/** What a file held. */
interface Harvest {
  /** Usable logins, in the file's order. */
  logins: Incoming[];
  /** The rows left out. */
  skipped: ImportSkips;
}

/** The file's usable logins, each once: a repeated one keeps its place and takes the last password. */
export function incomingLogins(rows: PasswordRow[]): Harvest {
  const skipped: ImportSkips = { address: 0, username: 0, password: 0 };
  const logins = new Map<string, Incoming>();
  for (const login of rows.map(incoming)) {
    if (typeof login === 'string') skipped[login]++;
    else logins.set(keyOf(login), login);
  }
  return { logins: [...logins.values()], skipped };
}

/** Adds new logins and new passwords to `rows`. Ids stay, and nothing the file leaves out is removed. */
export function merged(rows: Login[], logins: Incoming[]) {
  const next = new Map(rows.map((row) => [keyOf(row), row]));
  const counts = { added: 0, updated: 0, unchanged: 0 };
  for (const login of logins) {
    const old = next.get(keyOf(login));
    counts[!old ? 'added' : old.password === login.password ? 'unchanged' : 'updated']++;
    next.set(keyOf(login), { ...login, id: old?.id ?? randomUUID() });
  }
  return { ...counts, rows: [...next.values()] };
}
