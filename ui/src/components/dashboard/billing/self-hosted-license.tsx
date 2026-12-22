/**
 * The billing page's self-hosted license section: the key the person's plan
 * includes, to copy onto their own server. Someone who still holds a license
 * sold by the browser sees that one too. A self-hoster's 402 links here
 * (#self-hosted). Its state lives in `use-self-hosted-license.ts`.
 */
'use client';

import { Loader2 } from 'lucide-react';
import { dateOf } from './model';
import { FOUNDERS_CALL } from './constants';
import { hasEnded, LICENSE_ANCHOR, licenseState, type IncludedLicense, type License } from './license-model';
import { useCopy, useSelfHostedLicense, type PlanShown, type SelfHostedLicenseState } from './use-self-hosted-license';

/** A plain secondary button, the page's look for a way out to Stripe. */
const Button = (props: React.ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button
    {...props}
    className="self-start rounded-md border border-border px-3 py-1.5 text-xs font-medium text-text hover:bg-text/5 disabled:opacity-50"
  />
);

/** The founders' booking page, as a link. */
const Founders = () => (
  <a className="underline" href={FOUNDERS_CALL} target="_blank" rel="noreferrer">
    book a time with the founders
  </a>
);

/** A key, read-only, with a button that copies it. */
function KeyField({ value }: { /** The key. */ value: string }) {
  const { copied, copy } = useCopy(value);
  return (
    <div className="flex flex-col gap-2 sm:flex-row">
      <input
        readOnly
        aria-label="License key"
        value={value}
        onFocus={(e) => e.target.select()}
        className="min-w-0 flex-1 rounded-md border border-border bg-bg-sunken px-2 py-1 font-mono text-xs text-text"
      />
      <Button onClick={copy}>Copy</Button>
      <span aria-live="polite" className="self-center text-xs text-text-dim">
        {copied ? 'Copied' : ''}
      </span>
    </div>
  );
}

/** After a payment, that the old key is to be swapped before it stops. */
function SwapNotice({ license }: { /** The license. */ license: IncludedLicense | License }) {
  if (!license.previousExpiresAt) return null;
  return (
    <p className="text-xs text-yellow">
      New key issued {dateOf(license.issuedAt)}. Replace <code>OYA_LICENSE_KEY</code> before{' '}
      {dateOf(license.previousExpiresAt)}, when the old key stops.
    </p>
  );
}

/** The key the person's plan includes, and how to use it. */
function Included({ license }: { /** The license. */ license: IncludedLicense }) {
  const until = dateOf(license.expiresAt);
  if (hasEnded(license))
    return (
      <p className="text-sm text-text-secondary">
        Your plan’s key stopped working {until}. {FREE_LIMIT}
      </p>
    );
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-text">
        Included with <span className="capitalize">{license.plan}</span>: {license.browsers} self-hosted browsers at
        once. This key works until {until}.
      </p>
      <SwapNotice license={license} />
      <KeyField value={license.key} />
      <p className="text-xs text-text-secondary">
        Set it as <code>OYA_LICENSE_KEY</code> on your server and restart. You get a new key here with each payment.
      </p>
    </div>
  );
}

/** What a self-hosted server runs with no license, and what each plan adds. */
const FREE_LIMIT = '5 self-hosted browsers at once run free. Starter includes a license for 50, and Growth for 250.';

/** One line on the license's billing: renewing, failed payment, or ending. */
function Standing({ license }: { /** The license. */ license: License }) {
  const until = dateOf(license.expiresAt);
  const state = licenseState(license);
  if (state === 'past_due')
    return (
      <p className="text-xs text-yellow">
        Your last payment failed. No new key is issued until it succeeds. Your current key works until {until}.
      </p>
    );
  if (state === 'expired')
    return <p className="text-xs text-text-secondary">Your key stopped working {until}. 5 browsers run free.</p>;
  if (state === 'cancelled')
    return (
      <p className="text-xs text-text-secondary">Cancelled. Your key works until {until}, then 5 browsers run free.</p>
    );
  return null;
}

/** A license sold by the browser: its size, renewal, key and card. No longer sold, so it can only be kept. */
function SoldByBrowser({
  s,
  license,
}: {
  /** The section's state. */ s: SelfHostedLicenseState;
  /** The license. */ license: License;
}) {
  const period = license.interval === 'year' ? 'yearly' : 'monthly';
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-text">
        {license.browsers} browsers, {period}.{license.renewsAt ? ` Renews ${dateOf(license.renewsAt)}.` : ''}
      </p>
      <SwapNotice license={license} />
      <Standing license={license} />
      <KeyField value={license.key} />
      <p className="text-xs text-text-secondary">
        Set it as <code>OYA_LICENSE_KEY</code> on your server and restart. This key works until{' '}
        {dateOf(license.expiresAt)}.
      </p>
      {license.renewsAt && (
        <p className="text-xs text-text-secondary">
          This license is no longer sold. Yours keeps its price and renews as usual.
        </p>
      )}
      <Button onClick={() => void s.manage()}>
        {licenseState(license) === 'past_due' ? 'Update card' : 'Change card, see receipts or cancel'}
      </Button>
      {s.error && <p className="text-xs text-red">{s.error}</p>}
    </div>
  );
}

/** The wait for the key after paying. */
function Pending({ slow }: { /** Whether it is taking long. */ slow: boolean }) {
  if (slow)
    return (
      <div className="flex flex-col gap-2 text-sm text-text-secondary">
        <p>
          Still issuing. Refresh in a minute, or <Founders />.
        </p>
        <Button onClick={() => window.location.reload()}>Refresh</Button>
      </div>
    );
  return (
    <p className="flex items-center gap-2 text-sm text-text-secondary" role="status">
      <Loader2 className="h-4 w-4 animate-spin" /> Payment received. Issuing your key…
    </p>
  );
}

/** That the licenses could not be read, which changes nothing about them. */
const Failed = ({ retry }: { /** Loads them again. */ retry: () => void }) => (
  <div className="flex flex-col gap-2 text-sm text-text-secondary">
    <p role="alert">Couldn’t load your license. Your key still works until its expiry date.</p>
    <Button onClick={retry}>Try again</Button>
  </div>
);

/** What the section shows for the person's state. */
function Body({ s }: { /** The section's state. */ s: SelfHostedLicenseState }) {
  if (s.failed) return <Failed retry={s.reload} />;
  const { license, included } = s.data!;
  return (
    <>
      {s.pending && <Pending slow={s.slow} />}
      {!s.pending && included && <Included license={included} />}
      {license && <SoldByBrowser s={s} license={license} />}
      {!s.pending && !included && !license && <p className="text-sm text-text-secondary">{FREE_LIMIT}</p>}
    </>
  );
}

/** The self-hosted license section; nothing on a self-hosted server or before it loads. */
export function SelfHostedLicense(plan: PlanShown) {
  const s = useSelfHostedLicense(plan);
  if (!s.failed && !s.data?.enabled) return null;
  return (
    <section id={LICENSE_ANCHOR} className="flex flex-col gap-3">
      <div className="border-b border-border pb-2">
        <h2 id={`${LICENSE_ANCHOR}-title`} tabIndex={-1} className="text-sm font-semibold tracking-tight text-text">
          Self-hosted license
        </h2>
      </div>
      <Body s={s} />
    </section>
  );
}
