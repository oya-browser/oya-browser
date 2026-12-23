/** Taking in a passwords file from Settings: one press saves it here and hands it to the person's agents. */
import type { ImportSkips, ImportSummary, LoginFailure, LoginReply } from '../../../shared/personal-logins.ts';
import { ViewModel } from '../../core/view-model.ts';
import type { OyaBrowser } from '../../core/bridge.ts';

/** Failures only an import can meet. */
export type ImportFailure = 'columns' | 'too-large' | 'unreadable' | 'capacity';

/** What the row says. Counts and advice only, never a login. */
interface State {
  /** A file is being chosen, saved or sent. */
  busy: boolean;
  /** How it is going, or how the last one went. */
  text: string;
  /** Nothing was saved, and `text` says why. */
  failed: boolean;
  /** Goes up as each import ends, cancelled ones too, so the saved list knows to reopen. */
  finished: number;
}

/** An export is plain text, so every ending that is done with the file asks for it to go. */
const DELETE_FILE = 'Delete the CSV file: its passwords aren’t encrypted.';
/** When agents still need the file, it goes after the retry. */
const THEN_DELETE = 'then delete it: its passwords aren’t encrypted.';

/** Why nothing was imported. */
const FAILURES: Partial<Record<LoginFailure, string>> = {
  unavailable: 'Sign in and switch to Human Mode, with recording and automation stopped, to import.',
  locked: 'Unlock your system keychain and try again. Nothing was imported.',
  stale: 'Your account or profile changed. Nothing was imported.',
  columns:
    'Oya found no website, username and password columns separated by commas. Export a passwords CSV and try again.',
  'too-large': 'This file is too large to be a passwords export. Nothing was imported.',
  unreadable: 'Oya couldn’t read this file. Save it as a UTF-8 CSV and try again. Nothing was imported.',
  limit: 'These passwords are too large to save together. Nothing was imported.',
};

/** Thousands are grouped, as the list's own counts are. */
const count = (n: number): string => n.toLocaleString('en-US');

/** The parts that happened, each with its number. */
const parts = (list: [number, string][]): string =>
  list.flatMap(([n, what]) => (n ? [`${count(n)} ${what}`] : [])).join(', ');

/** How many rows were left out, and why. */
function skippedText({ address, username, password }: ImportSkips): string {
  const why = parts([
    [username, 'without a usable username'],
    [address, 'without a usable website address'],
    [password, 'with a missing or invalid password'],
  ]);
  return why && `${count(address + username + password)} skipped (${why})`;
}

/** The file held nothing new. */
const alreadyText = (n: number): string =>
  n === 1 ? 'This password was already saved.' : `All ${count(n)} passwords were already saved.`;

/** What this device now has. */
function savedText({ added, updated, unchanged, skipped }: ImportSummary): string {
  const left = skippedText(skipped);
  if (!added && !updated && !left) return alreadyText(unchanged);
  const saved = parts([
    [added, 'added'],
    [updated, 'updated'],
    [unchanged, 'unchanged'],
  ]);
  return `${[saved, left].filter(Boolean).join(', ')}.`;
}

/** What the agents have, and what to do with the file now. */
function agentsText(agents: NonNullable<ImportSummary['agents']>): string {
  if (agents === 'offline')
    return `Your agents didn’t get them because Oya isn’t connected to your server. Connect and import the file again, ${THEN_DELETE}`;
  if (agents === 'unconfirmed')
    return `Oya couldn’t confirm your agents got them. Import the file again to retry, ${THEN_DELETE}`;
  return `Your agents can use ${count(agents.sites)} of them, one per website. ${DELETE_FILE}`;
}

/** The whole result, in the order it happened. */
export function importText(done: ImportSummary): string {
  if (done.agents) return `${savedText(done)} ${agentsText(done.agents)}`;
  const left = skippedText(done.skipped);
  return left ? `No passwords imported. ${left}.` : 'No passwords imported. This file has none.';
}

/** Why it failed; a full vault says by how much. */
export function importFailure(error: LoginFailure, total = 0): string {
  if (error === 'capacity')
    return `Oya can save up to 5,000 passwords. This import would make ${count(total)}, so nothing was imported.`;
  return FAILURES[error] ?? 'Oya couldn’t save your passwords. Nothing was changed.';
}

/** The import row in Settings. */
export class PasswordImportViewModel extends ViewModel<State> {
  /** The main process, which reads the file; its contents never come here. */
  private readonly bridge: Pick<OyaBrowser, 'personalLogins'>;

  /** Nothing to say until the person imports. */
  constructor(bridge: Pick<OyaBrowser, 'personalLogins'>) {
    super({ busy: false, text: '', failed: false, finished: 0 });
    this.bridge = bridge;
  }

  /** Asks for a file and takes it in. A cancelled one leaves nothing behind but the reopened list. */
  async run(): Promise<void> {
    if (this.state.busy) return;
    this.set({ busy: true, failed: false, text: 'Importing passwords…' });
    const reply = await this.bridge.personalLogins({ op: 'import' }).catch(() => ({ error: 'storage' }) as LoginReply);
    const finished = this.state.finished + 1;
    if ('error' in reply)
      return this.set({ busy: false, finished, failed: true, text: importFailure(reply.error, reply.total) });
    const done = 'imported' in reply ? reply.imported : null;
    this.set({ busy: false, finished, text: done ? importText(done) : '' });
  }
}
