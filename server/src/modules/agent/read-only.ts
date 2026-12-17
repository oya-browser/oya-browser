/**
 * A run that may only read: what a hosted assistant uses to look something up for a contact. The contact's words and
 * the page's own text both steer such a run, so what it may do is decided here in code and not by asking the model:
 * a fixed list of tools, public addresses only, and no control that books, pays, signs in or sends.
 */
import { assertPublicPage } from '../../platform/net-guard.ts';
import { elementOf, elementsOf } from './recorder.ts';
import { pageUrl, documentOf } from './changes.ts';

/**
 * Tools that read the page or move around it, each noting the address it read, which leftPublic checks; read_elements
 * does not, and analyze_page covers it. Typing, keys, scripts, files, dialogs, tabs and notes are left out.
 */
const READ_TOOLS = new Set([
  'analyze_page',
  'find',
  'click',
  'navigate',
  'scroll',
  'hover',
  'wait',
  'wait_for',
  'go_back',
]);
/** Elements a person fills in. With nothing typed or chosen, no form can be completed. */
const FIELDS = new Set(['input', 'textarea', 'select']);
/**
 * Words on a control that commits to something.
 * shortcut: English only. No typing and no login are the real protection; add languages when assistants read other sites.
 */
const COMMITS =
  /\b(?:book|reserve|buy|pay|purchase|check ?out|basket|cart|join|sign|register|subscribe|log ?in|log ?on|rsvp|bag|submit|confirm|send|donate|robot|place order|order now|apply now|enrol+|claim|delete|cancel)\b/i;

/** Words on a link that acts when it is opened. "Book a class" is left out: it opens a timetable far more often. */
const ACTING_LINK = /\b(?:add to|confirm|cancel|delete|unsubscribe|check ?out|log ?out|sign ?out)\b/i;
/** Addresses that act when they are opened, as carts and one-click confirmations do. */
const ACTING_PATH =
  /(?:^|[/?&=_-])(?:add[-_]to[-_]\w+|cart|basket|checkout|confirm|cancel|delete|unsubscribe|log-?out)(?:$|[/?&=_-])/i;

/** The tools a read-only run is offered. */
export const readTools = (tools) => tools.filter((tool) => READ_TOOLS.has(tool.function.name));

/** Why a read-only run may not make this call, or undefined when it may. */
export async function refusedRead(browserId: string, name: string, args): Promise<string | undefined> {
  if (!READ_TOOLS.has(name)) return refusal('that tool is not available');
  if (name === 'navigate') return refusedAddress(browserId, args?.url);
  return name === 'click' ? refusedClick(browserId, args?.element_id) : undefined;
}
/** What the model is told: what it can still do, and how to finish when that is not enough. */
const refusal = (why: string) =>
  `Error: this run only reads public pages, and ${why}. Read the page, follow links and change what it shows; if that cannot answer, finish with FAILED: and what you found.`;

/** Only an address the page itself links to: one the model wrote, even on this site, could carry the contact's message to its owner. */
async function refusedAddress(browserId: string, url) {
  const here = pageUrl(browserId);
  const target = String(url ?? '');
  if (!elementsOf(browserId).some((e) => e.href && resolved(e.href, here) === target))
    return refusal('that address is not linked from this page');
  return refusedPage(target);
}
/** How a run ends that a redirect or a script took to a private address. */
export const LEFT_PUBLIC = 'FAILED: the site led to an address that is not a public web page.';
/** Whether the page now open is not public: its address was checked before the click, and the site can send the browser on. */
export async function leftPublic(browserId: string): Promise<boolean> {
  const url = pageUrl(browserId);
  return !!url && !(await isPublic(url));
}
/** Whether an address is a public web page. */
const isPublic = (url: string) =>
  assertPublicPage(url).then(
    () => true,
    () => false,
  );
/** A private or malformed address is never opened, nor one that acts by being opened. */
async function refusedPage(url: string): Promise<string | undefined> {
  if (!(await isPublic(url))) return refusal('that address is not a public web page');
  const { pathname, search } = new URL(url);
  return ACTING_PATH.test(pathname + search) ? refusal('opening that address may book or change something') : undefined;
}
/** A link is followed when its address is public; any other control only when nothing about it commits to anything. */
async function refusedClick(browserId: string, id) {
  const element = elementOf(browserId, id);
  if (!element) return refusal('that element is not on the page you last read');
  const here = pageUrl(browserId);
  const href = element.href && resolved(element.href, here);
  if (!href || documentOf(href) === documentOf(here ?? '')) return refusedControl(element);
  return ACTING_LINK.test(labelOf(element)) ? refusal('that link may book or change something') : refusedPage(href);
}
/** Everything a control calls itself. */
const labelOf = (element) => [element.ariaLabel, element.text, element.label].filter(Boolean).join(' ').trim();
/** Why a control that stays on the page may not be clicked. */
function refusedControl(element) {
  const label = labelOf(element);
  if (FIELDS.has(element.tag) || 'formName' in element) return refusal('forms are not available');
  if (!label) return refusal('that control has no label');
  return COMMITS.test(label) ? refusal('that control may book, pay, sign in or send something') : undefined;
}
/** An address as the page means it, or the empty string when it is none. */
const resolved = (href: string, base?: string) => (URL.canParse(href, base) ? new URL(href, base).href : '');
