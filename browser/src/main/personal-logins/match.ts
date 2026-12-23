/** Which saved addresses may be offered on a page. Exports often hold a site's bare domain, not its `www.` one. */
import type { LoginLabel } from '../../shared/personal-logins.ts';
import { DOMAIN_LABELS } from './constants.ts';

/** An address made of numbers has no owner domain to relate it to. */
const NUMERIC_HOST = /^\[|^[\d.]+$/;

/** The label a site may carry or drop and still be itself. */
const WWW = 'www.';

/**
 * The origins whose logins fit `page`, its own first, then the same site with or without `www.`. No other
 * subdomain counts, `login.` and `accounts.` included: on a shared host those can be a stranger's page, and
 * without a public-suffix list nothing here can tell that host from a company's own domain.
 */
export function relatedOrigins(page: string): string[] {
  const url = URL.parse(page);
  if (!url || url.port || NUMERIC_HOST.test(url.hostname)) return [page];
  const { hostname } = url;
  const bare = hostname.startsWith(WWW) ? hostname.slice(WWW.length) : '';
  if (bare.split('.').length >= DOMAIN_LABELS) return [page, `https://${bare}`];
  return [page, `https://${WWW}${hostname}`];
}

/** The accounts that fit `page`, those saved for its exact address first. */
export function relatedLogins<Row extends Pick<LoginLabel, 'origin'>>(rows: Row[], page: string): Row[] {
  return relatedOrigins(page).flatMap((origin) => rows.filter((row) => row.origin === origin));
}
