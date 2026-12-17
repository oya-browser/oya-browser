/** Browser-safe timing entry point shared with the Studio renderer, which cannot import Node APIs. */
import { STEP } from './constants.ts';

/** Accept only a bounded literal, so a pause cannot become code or silently run for zero time. */
export function pauseMilliseconds(ms: unknown, index?: number): number {
  const error = pauseError(ms, index);
  if (error) throw new Error(error);
  return ms as number;
}

/** Use the same error for the open Studio field and a file submitted for replay. */
export function pauseError(ms: unknown, index?: number) {
  if (typeof ms === 'number' && Number.isInteger(ms) && ms >= 1 && ms <= STEP.MAX_PAUSE_MS) return;
  const label = index === undefined ? 'A timed pause' : `Step ${index + 1}`;
  return `${label} needs a whole number from 1 to ${STEP.MAX_PAUSE_MS} ms.`;
}

/** Upper bound shown before a draft reaches normalization. */
export const MAX_PAUSE_MS = STEP.MAX_PAUSE_MS;
