/** Keep the Notes workflow on the same SDK transport and project lease as other playground runs. */
import { projectSdk } from './sdk-example';
import { savedLogin } from './notes.example.mjs';
import { notesPage } from './notes-page.example.mjs';

/** Only the host may select a profile or retire the browser attached to it. */
interface NotesHost {
  /** Record the profile before storing credentials. */ track: (profile: string, nonce: string) => void;
  /** Launch only the profile recorded by this invocation. */ open: (profile: string) => Promise<string>;
  /** Confirm both browser shutdown and profile deletion. */ close: () => Promise<boolean>;
  /** Append a verified milestone to the output. */ log: (line: string) => void;
}

/** Provide the same cancellation-aware SDK client for the task and its independent cleanup. */
export function runNotes(key: string, signal: AbortSignal, host: NotesHost) {
  const client = (scope: AbortSignal) => projectSdk(key, scope);
  return savedLogin({ client, signal, ...host, page: notesPage });
}
