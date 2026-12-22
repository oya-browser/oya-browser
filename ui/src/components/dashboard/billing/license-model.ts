/**
 * What the self-hosted license section reckons: the key a plan includes, and
 * what a license once sold by the browser says of its billing.
 */

/** How often a pending key is looked for, in ms. */
export const LICENSE_POLL_MS = 3000;
/** How long a pending key is looked for before the page says it is slow, in ms. */
export const LICENSE_SLOW_MS = 30_000;
/** The section's anchor, which the server's 402 links to. */
export const LICENSE_ANCHOR = 'self-hosted';
/** How long "Copied" shows, in ms. */
export const COPIED_MS = 2000;

/** The license a plan includes, as the server shows it. */
export interface IncludedLicense {
  /** The plan it came with. */
  plan: string;
  /** Cloud browsers at once. */
  browsers: number;
  /** The key to set as OYA_LICENSE_KEY. */
  key: string;
  /** When the key stops working. */
  expiresAt: string;
  /** When the key was issued. */
  issuedAt: string;
  /** When the previous key stops, while it still works after a payment. */
  previousExpiresAt: string | null;
}

/** A license sold by the browser, as the server shows it to its buyer. */
export interface License {
  /** Its id. */
  id: string;
  /** Cloud browsers at once. */
  browsers: number;
  /** month or year. */
  interval: string;
  /** The key to set as OYA_LICENSE_KEY. */
  key: string;
  /** When the key stops working. */
  expiresAt: string;
  /** When the key was issued. */
  issuedAt: string;
  /** Stripe's subscription status, or null when Stripe could not say. */
  status: string | null;
  /** Whether it is set to end at the period's close. */
  cancelAtPeriodEnd: boolean;
  /** When it renews, or null when it will not. */
  renewsAt: string | null;
  /** When the previous key stops, while it still works after a renewal. */
  previousExpiresAt: string | null;
}

/** Whether the person just came back from paying. */
export const justPaid = () =>
  typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('license') === 'paid';

/** Whether a key has stopped working. */
export const hasEnded = (license: { /** When the key stops. */ expiresAt: string }, now = Date.now()) =>
  new Date(license.expiresAt).getTime() <= now;

/** How much earlier than its period a key may be dated: Stripe makes the invoice and the period moments apart. */
const ISSUE_SLACK_MS = 3_600_000;

/** Whether a plan's key was paid for in the period that began at `since`, rather than left from an earlier one. */
export const isCurrent = (key?: IncludedLicense | null, since?: string) =>
  Boolean(key && !hasEnded(key) && Date.parse(key.issuedAt) + ISSUE_SLACK_MS >= Date.parse(since ?? key.issuedAt));

/** Which state a license is in, for what the section says about it. */
export function licenseState(license: License, now = Date.now()) {
  if (hasEnded(license, now)) return 'expired';
  if (license.status === 'past_due' || license.status === 'unpaid') return 'past_due';
  if (license.cancelAtPeriodEnd || license.status === 'canceled') return 'cancelled';
  return 'active';
}
