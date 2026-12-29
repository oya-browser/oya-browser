/** Race a browser promise against a cancellation and a deadline, without leaving a timer behind. */
import { DEADLINE_MS } from './constants';
import { failure, UNAVAILABLE } from './read';

/** Release both listeners when the API settles or the visitor leaves. */
function watch(signal: AbortSignal, finish: (state: string) => void) {
  const stop = () => finish(UNAVAILABLE);
  const timer = setTimeout(() => finish('Timed out'), DEADLINE_MS);
  signal.addEventListener('abort', stop, { once: true });
  return () => {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
  };
}

/** Treat both synchronous errors and rejected promises as unavailable individual measurements. */
async function readSafely<T>(read: () => Promise<T>) {
  try {
    return await read();
  } catch (error) {
    return failure(error);
  }
}

/** Release listeners before publishing a result, including on abort. */
function resolution<T>(signal: AbortSignal, resolve: (value: T | string) => void) {
  const clean = watch(signal, finish);
  /** Promises settle at most once, even if the underlying API responds late. */
  function finish(value: string | T) {
    clean();
    resolve(value);
  }
  return finish;
}

/** Whichever event wins, release the timer and ignore later completions. */
export function bounded<T>(read: () => Promise<T>, signal: AbortSignal): Promise<T | string> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve(UNAVAILABLE);
    const finish = resolution<T>(signal, resolve);
    void readSafely(read).then(finish);
  });
}
