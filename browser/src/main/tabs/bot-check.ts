/**
 * Recognizes a page a website shows instead of its own to ask whether a person is there. Oya never answers
 * one: a recording leaves it out, and a test run waits for the person.
 *
 * Only whole-page checks count, by address or title, never a widget: plenty of ordinary pages carry a CAPTCHA in
 * a form or write about them, and stopping on those would stop runs that work.
 *
 * shortcut: the checks seen so far, and Cloudflare's page by its English title; add a site's address here when a
 * live run in qa/recorder-evals meets a check that is not recognized.
 */
import type { WebContents } from 'electron';

/** A site's own check page: whose it is, and where it lives. */
interface CheckAddress {
  /** The site's host names. */
  host: RegExp;
  /** The check's path. */
  path: RegExp;
}

/** Check pages with an address of their own. */
const ADDRESSES: readonly CheckAddress[] = [
  { host: /(^|\.)google\.[a-z]{2,3}(\.[a-z]{2})?$/, path: /^\/sorry\// },
  { host: /(^|\.)amazon\.[a-z]{2,3}(\.[a-z]{2})?$/, path: /^\/(checkpoint\/|errors\/validateCaptcha)/ },
];

/** Titles of check pages shown at the address the person asked for: Cloudflare's. */
const TITLES: readonly string[] = ['Just a moment...'];

/** What a page is recognized by. */
type Page = Pick<WebContents, 'getURL' | 'getTitle'> & Partial<Pick<WebContents, 'isDestroyed'>>;

/** The host asking for a person in this tab, or undefined when the page is an ordinary one or is gone (Electron then leaves its view without contents). */
export function botCheck(contents: Page | undefined): string | undefined {
  if (!contents || contents.isDestroyed?.()) return undefined;
  const url = URL.parse(contents.getURL());
  if (!url || !/^https?:$/.test(url.protocol)) return undefined;
  const known = ADDRESSES.some(({ host, path }) => host.test(url.hostname) && path.test(url.pathname));
  return known || TITLES.includes(contents.getTitle()) ? url.host : undefined;
}
