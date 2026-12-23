/** Page reads that always end: a page stuck in its own script never answers, and a run must not wait on it forever. */
import { withinTime } from '../../shared/within-time.ts';
import { NATIVE_VALIDATION } from './constants.ts';
import { NOT_READY, StepError } from './step-error.ts';
/** `work` that waits on the page, given up on after PAGE_MS in words the step can report. */
export const pageBound = <T>(work: Promise<T>): Promise<T> =>
  withinTime(work, NATIVE_VALIDATION.PAGE_MS, () => new StepError(NOT_READY));
/**
 * Runs `code`, one expression, in the page. Code that was given up on stays queued in a stuck page, so it refuses to
 * run once its time is up: it could otherwise change a page the run has moved on from.
 */
export function readPage(run: (code: string) => Promise<unknown>, code: string): Promise<unknown> {
  const until = Date.now() + NATIVE_VALIDATION.PAGE_MS;
  const body = code.trim().replace(/;$/, '');
  return pageBound(run(`(()=>{if(Date.now()>${until})throw Error('Too late');return (${body}\n);})()`));
}
