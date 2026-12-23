/** Why a step did not run, in words a person can act on. */

/** What a step says when nothing better is known: the real error goes to the log, never to the person. */
export const NOT_READY = 'the page was not ready in time.';

/**
 * A step's failure as the end of a sentence ("Step 3 did not run: its target is disabled.").
 * Any other error is Electron's or the engine's own text, which says nothing to a person.
 */
export class StepError extends Error {
  /** Waiting cannot help: the run's tab is gone, or the engine lacks the capability. */
  readonly final: boolean;
  /** `final` ends the step at once instead of trying again until its timeout. */
  constructor(message: string, final = false) {
    super(message);
    this.final = final;
  }
}

/** Why an attempt that sent no input should be tried again; rethrows what waiting cannot fix. */
export function waitReason(error: unknown): string {
  const text = String((error as Error | undefined)?.message ?? error);
  if (error instanceof StepError ? error.final : /unsupported/i.test(text)) throw error;
  if (error instanceof StepError) return text;
  console.error('[workflow] step not ready:', text);
  return NOT_READY;
}
