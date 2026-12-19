/**
 * A time limit on a promise. Validation uses it so a run never waits forever
 * to start, and the recorder so a page that stops answering (an open alert, a
 * hung renderer) cannot wedge every later start, stop and save behind it.
 */

/** Construct a caller-specific error only if the deadline wins. Existing callers supply text. */
export function withinTime<T>(promise: Promise<T>, ms: number, failure?: string | (() => Error)): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(typeof failure === 'function' ? failure() : new Error(failure)), ms);
  });
  return Promise.race([promise, expired]).finally(() => clearTimeout(timer));
}
