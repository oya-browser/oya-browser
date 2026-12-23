/**
 * A password manager's CSV export (the Passwords app, Safari, Chrome, Firefox, 1Password, Bitwarden) as rows.
 * macOS keeps the Passwords app's keychain to Apple's own apps, so an export is the only way in. The file is
 * read once, and no error carries any of it.
 */
import { open } from 'node:fs/promises';
import type { OpenDialogOptions } from 'electron';
import type { AppServices } from '../app/services.ts';
import { MAX_PASSWORD_CSV_BYTES } from './constants.ts';
import { LoginError } from './entries.ts';

/** One row of an export, as written there. */
export interface PasswordRow {
  /** The site's address. */
  url: string;
  /** The account name. */
  username: string;
  /** The password. */
  password: string;
}

/** The names each column goes by across exporters, lower-cased. */
const COLUMNS: Record<keyof PasswordRow, readonly string[]> = {
  url: ['url', 'website', 'web site', 'login_uri', 'login uri'],
  username: ['username', 'user name', 'login_username', 'login name'],
  password: ['password', 'login_password'],
};

/** Some managers keep the account's email in a column of its own and leave the username empty. */
const EMAIL = 'email';

/** A CSV token: a separator, a line break, a quoted field, or a run of plain text. */
const CSV_TOKEN = /,|\r?\n|"(?:[^"]|"")*"|[^,\r\n"]+/g;

/** The open dialog: where the Passwords app puts its export is the person's choice. */
const CHOOSE: OpenDialogOptions = {
  title: 'Import passwords',
  buttonLabel: 'Import',
  message: 'Choose a passwords CSV. In the Passwords app: File > Export All Passwords.',
  properties: ['openFile'],
  filters: [{ name: 'Passwords (CSV)', extensions: ['csv'] }],
};

/** RFC 4180 rows: a quoted field may hold commas, doubled quotes and line breaks. */
export function csvRows(text: string): string[][] {
  const rows: string[][] = [[]];
  let field = '';
  for (const [token] of `${text.replace(/^\uFEFF/, '')}\n`.matchAll(CSV_TOKEN)) field = take(rows, field, token);
  return rows.filter((row) => row.some(Boolean));
}

/** Adds one token to the rows read so far; answers the field still being read. */
function take(rows: string[][], field: string, token: string): string {
  if (token !== ',' && !token.endsWith('\n')) return field + unquoted(token);
  rows.at(-1)!.push(field);
  if (token.endsWith('\n')) rows.push([]);
  return '';
}

/** A field's text: a quoted one loses its quotes and has its doubled quotes halved. */
const unquoted = (token: string): string => (token.startsWith('"') ? token.slice(1, -1).replaceAll('""', '"') : token);

/** Every row of an export, by its header; incomplete ones too, so the import can say what it left out. */
export function passwordRows(text: string): PasswordRow[] {
  const [header = [], ...rows] = csvRows(text);
  const names = header.map((name) => name.trim().toLowerCase());
  const at = (column: keyof PasswordRow) => names.findIndex((name) => COLUMNS[column].includes(name));
  const [url, username, password, email] = [at('url'), at('username'), at('password'), names.indexOf(EMAIL)];
  if (url < 0 || password < 0) throw new LoginError('columns');
  const cell = (row: string[], column: number) => row[column] ?? '';
  const named = (row: string[]) => cell(row, username) || cell(row, email);
  return rows.map((row) => ({ url: cell(row, url), username: named(row), password: cell(row, password) }));
}

/** The export's text, refused when it is too big to be one, or not UTF-8: guessing would save damaged passwords. */
async function readExport(file: string): Promise<string> {
  // One handle for both: the file measured is the file read, even if its path is swapped in between.
  await using handle = await open(file);
  if ((await handle.stat()).size > MAX_PASSWORD_CSV_BYTES) throw new LoginError('too-large');
  return new TextDecoder('utf-8', { fatal: true }).decode(await handle.readFile());
}

/** The rows of the chosen file; a file that cannot be read is told apart from one with the wrong columns. */
export async function readPasswordFile(file: string): Promise<PasswordRow[]> {
  const text = await readExport(file).catch((error: unknown) => {
    throw error instanceof LoginError ? error : new LoginError('unreadable');
  });
  return passwordRows(text);
}

/** Asks for the file over the person's window: its path, or null when they cancelled. */
export async function choosePasswordFile({ electron, shell }: Pick<AppServices, 'electron' | 'shell'>) {
  const picked = await electron.dialog.showOpenDialog(shell.window!, CHOOSE);
  return picked.canceled ? null : (picked.filePaths[0] ?? null);
}
