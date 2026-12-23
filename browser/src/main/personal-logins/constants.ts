/** Bound local state and native operations even when the session file is corrupt or a frame hangs. */
export const LOGIN_DIRECTORY = 'personal-logins';
/** Reject unknown vault versions to preserve data during downgrades. */
export const LOGIN_REVISION = 1;
/** Bound synchronous decryption and UI work, while holding a whole password manager's export. */
export const MAX_LOGINS = 5000;
/** Account names may contain a full email address. */
export const MAX_USERNAME = 320;
/** Bound even generated passphrases. */
export const MAX_PASSWORD = 4096;
/** Keep a full origin legible in the trusted prompt. */
export const MAX_SITE = 512;
/** Reject oversized files before decrypting them. */
export const MAX_FILE_BYTES = 16_777_216;
/** Expire an unclaimed preload message promptly. */
export const FILL_TIMEOUT_MS = 5000;
/** Forget inactive settings views and their drafts. */
export const EDIT_TIMEOUT_MS = 180_000;
/** Discard an unanswered manual save suggestion. */
export const OFFER_TIMEOUT_MS = 30_000;
/** Exclude delayed redirects unrelated to the last input. */
export const SIGNIN_GESTURE_MS = 5000;
/** Largest password export read: tens of thousands of logins, never an unrelated big file. */
export const MAX_PASSWORD_CSV_BYTES = 20_971_520; // 20 MiB
/** The server's part of an import is given up after this, leaving the local save as it is. */
export const UPLOAD_TIMEOUT_MS = 15_000;
/** The window regains focus shortly after a file dialog closes; the saved list can only open once it has. */
export const FOCUS_RETURN_MS = 2000;
/** A domain with an owner has at least a name and a suffix. */
export const DOMAIN_LABELS = 2;
/** Newly created vault directories are owner-only before the first write. */
export const VAULT_MODE = 0o700;
/** An exposed form must not be readable through desktop automation or a new recording. */
export const AUTOMATION_PAUSED = 'Finish signing in or reload the filled tab before starting automation or recording.';
/** A fresh AES-256 key is wrapped by the system keychain on every write. */
export const DATA_KEY_BYTES = 32;
/** GCM's standard nonce size. */
export const NONCE_BYTES = 12;
/** Authenticate the full encrypted payload before attempting to parse it. */
export const TAG_BYTES = 16;
/** Size of the unsigned length that precedes the OS-wrapped key. */
export const LENGTH_BYTES = 4;
