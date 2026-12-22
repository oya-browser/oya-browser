/**
 * Reads a paid Stripe invoice for the license it buys: a $20-a-browser license
 * someone already holds, or a plan that includes one. Shared by issuing keys
 * and by taking them back.
 */
import { MS_PER_SECOND } from '../../platform/constants.ts';
import { licenseIntervalOf, planOfPrice } from './config.ts';
import { LICENSE_KIND, PLANS } from './constants.ts';
import type { Stripe } from './stripe.ts';

/** A Stripe object, as far as it is read here. */
export type StripeObject = Record<string, any>;

/** The most lines Stripe answers in one page. */
const LINES_PAGE = 100;

/** A Stripe timestamp (seconds) as an ISO time. */
export const iso = (seconds: number) => new Date(seconds * MS_PER_SECOND).toISOString();

/** The subscription details an invoice carries: on `parent` from API 2025-03-31, on itself before. */
export const detailsOf = (invoice: StripeObject) =>
  invoice.parent?.subscription_details ?? invoice.subscription_details ?? {};

/** A line's price id: under `pricing` from API 2025-03-31, on `price` before. */
export const priceOfLine = (line: StripeObject) => line.pricing?.price_details?.price ?? line.price?.id;

/** Whether an invoice is for a license sold by the browser: its subscription's metadata says so. */
export const isLicense = (invoice: StripeObject) => detailsOf(invoice).metadata?.kind === LICENSE_KIND;

/**
 * Of the lines `bought` picks, the one for the period paid. After a change Stripe adds proration lines for the old
 * period first, and a credit for what was given up; the latest period that is charged is the one paid.
 */
const latest = (lines: StripeObject[], bought: (priceId: string) => unknown) =>
  lines
    .filter((line) => bought(priceOfLine(line)) && !(Number(line.amount) < 0))
    .sort((a, b) => Number(b.period?.end) - Number(a.period?.end))[0];

/** The line that is the license sold by the browser, or undefined for an invoice of anything else. */
export const licenseLine = (invoice: StripeObject) => latest(invoice.lines?.data || [], licenseIntervalOf);

/** Whether a price is the base price of a plan that includes a license. */
const includesLicense = (priceId: string) => PLANS[planOfPrice(priceId)].license;

/** Every line of an invoice: an event carries only the first few, and a plan's metered prices can fill those. */
async function linesOf(stripe: Stripe, invoice: StripeObject): Promise<StripeObject[]> {
  if (!invoice.lines?.has_more) return invoice.lines?.data || [];
  return (await stripe.get(`/invoices/${invoice.id}/lines`, { limit: LINES_PAGE })).data;
}

/** The line that pays for a plan that includes a license, or undefined: usage alone and older plans include none. */
export async function includedLine(stripe: Stripe, invoice: StripeObject) {
  if (isLicense(invoice) || !detailsOf(invoice).metadata?.user_id) return undefined;
  return latest(await linesOf(stripe, invoice), includesLicense);
}
