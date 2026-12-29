/** Isolate each browser capability so one policy denial never hides other observations. */
import { MAX_LENGTH } from './constants';

/** A failed read is not evidence that a browser lacks an API. */
export const UNAVAILABLE = 'Unavailable';
/** Only explicit permission errors are reported as blocked. */
export const BLOCKED = 'Blocked';

/** Limit browser and permission errors to non-identifying status text. */
export function failure(error: unknown) {
  return error instanceof DOMException && ['SecurityError', 'NotAllowedError'].includes(error.name)
    ? BLOCKED
    : UNAVAILABLE;
}

/** Collapse browser exceptions to plain, non-identifying status text. */
export function attempt<T>(read: () => T | null | undefined) {
  try {
    return read() ?? UNAVAILABLE;
  } catch (error) {
    return failure(error);
  }
}

/** A single bounded line per value keeps the clipboard report faithful to the displayed rows. */
export function valueOf(read: () => unknown): string {
  return attempt(() => {
    const text = String(read() ?? '')
      .replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ')
      .trim();
    if (!text) return UNAVAILABLE;
    return text.length > MAX_LENGTH ? text.slice(0, MAX_LENGTH) + '…' : text;
  });
}
