/**
 * The Free plan's daily minutes on Oya's own model: how they are counted, and
 * the refusal a person gets when they are used. A new person runs on Oya's
 * model with nothing to set up; this is what keeps that from being unlimited.
 */
import { HttpError } from '../../platform/errors.ts';
import { Status } from '../../platform/http-status.ts';
import { MS_PER_HOUR } from '../../platform/constants.ts';
import { FREE_HOSTED_MINUTES, FREE_HOSTED_WINDOW_HOURS, HOSTED_SECONDS, SECONDS_PER_MINUTE } from './constants.ts';

export { FREE_HOSTED_MINUTES };

/** The ISO time the free minutes are counted from: usage is kept by the hour, so they return 24 to 25 hours on. */
export const windowStart = (now: number) => new Date(now - FREE_HOSTED_WINDOW_HOURS * MS_PER_HOUR).toISOString();

/** Whether a person's usage over the window has spent the free minutes. */
export const freeMinutesUsed = (used: Record<string, number>) =>
  (used[HOSTED_SECONDS] || 0) >= FREE_HOSTED_MINUTES * SECONDS_PER_MINUTE;

/**
 * The 402 for a run stopped at the free minutes. The desktop start page shows the message as it is, so it is whole
 * sentences a new person can act on; no `used`, so no client prints seconds as a usage line.
 */
export function freeMinutesRefusal(upgrade_url: string) {
  const one = FREE_HOSTED_MINUTES === 1;
  const used = one
    ? "Today's free minute is used up. It returns"
    : `Today's ${FREE_HOSTED_MINUTES} free minutes are used up. They return`;
  const why = `${used} 24 hours after you use ${one ? 'it' : 'them'}. To carry on now, add your own key in the Assistant.`;
  const details = { code: 'free_minutes_used', plan: 'free', limit: FREE_HOSTED_MINUTES, upgrade_url };
  return new HttpError(Status.PAYMENT_REQUIRED, why, details);
}

/**
 * The 400 for a Free person who picked another of Oya's models: the free minutes run the deployment's default only,
 * or a dearer model would spend the month's allowance in an hour.
 */
export const freeModelOnly = (model: string) =>
  new HttpError(Status.BAD_REQUEST, `The free minutes run on ${model}. Add your own key to use another model.`, {
    code: 'model_not_hosted',
  });
