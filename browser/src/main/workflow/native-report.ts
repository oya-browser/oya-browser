/** Workflow evidence remains explicit when safe screenshot masking is unavailable. */
import type { Draft, Step } from '../../workflow/index.ts';
import { StepError } from './step-error.ts';
import type { WorkerMessage } from './runs.ts';
/** Preserve the existing evidence contract without capturing secret-bearing pixels. */
export function evidenceOmitted(stepId: string): WorkerMessage {
  const message = 'Screenshot omitted: safe masking cannot be guaranteed for this page.';
  return { type: 'event', event: { at: Date.now(), kind: 'evidence', stepId, message } };
}

/** What a paused run says on a bot check: its line in the timeline, and what the person should do. */
export interface Asking {
  /** The timeline's line. */
  message: string;
  /** The summary under the run's title. */
  notice: string;
}
/** A website put a bot check in the way; only a person may answer it. */
export const asksForPerson = (host: string): Asking => ({
  message: `Paused: bot check on ${host}`,
  notice: `${host} shows a bot check. Switch to Human Mode, answer it in the run’s tab, then press Continue.`,
});
/** The person pressed Continue with the check still up. */
export const stillThere = (host: string): Asking => ({
  message: `Paused: bot check on ${host}`,
  notice: `The bot check on ${host} is still there. Answer it in Human Mode, then press Continue.`,
});

/** Why no element could be used: `matches` is the most any recorded target found. */
export const missReason = (matches: number): string =>
  matches > 1
    ? `${matches} elements match its target. Pick a more specific one.`
    : 'nothing on the page matches its target. Pick the target again.';

/** An address without its query, which can hold tokens. */
const shortAddress = (url: string): string => {
  const parsed = URL.parse(url);
  return parsed?.host ? parsed.host + parsed.pathname : 'an empty page';
};
/** What an assertion found instead; never the text itself, which can be private. */
export function mismatchReason(action: string, url: string, expected: string): string {
  if (action === 'assert_text') return 'its target does not have the expected text.';
  if (action === 'assert_value') return 'its target does not have the expected value.';
  const [actual, wanted] = [shortAddress(url), shortAddress(expected)];
  if (actual === wanted) return `the page is ${actual}, but the rest of its address differs.`;
  return `the page is ${actual}, not ${wanted}.`;
}

/** How a run that failed says so, with the step's number in the Steps list. */
export function failureMessage(error: unknown, draft: Draft, step: Step | undefined, sent: boolean): string {
  const text = String((error as Error | undefined)?.message ?? error);
  if (!step || !(sent || error instanceof StepError)) return text;
  const name = `Step ${draft.steps.findIndex((s) => s.id === step.id) + 1}`;
  if (!sent) return `${name} did not ${step.action.startsWith('assert_') ? 'pass' : 'run'}: ${text}`;
  if (error instanceof StepError) return `${name} may have gone through: ${text}`;
  console.error('[workflow] step outcome unknown:', text);
  return `${name} may have gone through. The browser lost track after sending it.`;
}
