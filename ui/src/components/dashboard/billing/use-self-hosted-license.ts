/**
 * The self-hosted license section's state: the keys the person holds, and the
 * wait for one after Checkout, which the Stripe webhook issues a moment after
 * the person returns.
 */
import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/components/auth-provider';
import { getLicense, licensePortal } from '@/lib/api';
import { offersPlans, useLeave, type Billing } from './use-plan';
import {
  COPIED_MS,
  isCurrent,
  justPaid,
  LICENSE_ANCHOR,
  LICENSE_POLL_MS,
  LICENSE_SLOW_MS,
  type IncludedLicense,
  type License,
} from './license-model';

/** What the server answers for the person's licenses. */
interface Loaded {
  /** False on a self-hosted server. */
  enabled: boolean;
  /** The license they buy by the browser, or null. */
  license: License | null;
  /** The license their plan includes, or null. */
  included?: IncludedLicense | null;
}

/** Loads the licenses, again whenever `reload` is called; a failure keeps what was already shown. */
function useLicense(token: string | null) {
  const [data, setData] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(() => {
    const show = (loaded: Loaded) => (setData(loaded), setFailed(false));
    if (token) getLicense(token).then(show, () => setFailed(true));
  }, [token]);
  useEffect(reload, [reload]);
  return { data, failed: failed && !data, reload };
}

/** After paying, looks for the key and the plan until both are there, less often once it is taking long, and says so. */
function useKeyWait(waiting: boolean, reload: () => void, reloadPlan: () => void) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    const poll = setInterval(() => (reload(), reloadPlan()), slow ? LICENSE_SLOW_MS : LICENSE_POLL_MS);
    const late = setTimeout(() => setSlow(true), LICENSE_SLOW_MS);
    return () => (clearInterval(poll), clearTimeout(late));
  }, [waiting, slow, reload, reloadPlan]);
  return slow;
}

/** Copies a key, and says so for a moment. */
export function useCopy(key: string) {
  const [copied, setCopied] = useState(false);
  const copy = () =>
    void navigator.clipboard?.writeText(key).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), COPIED_MS);
    });
  return { copied, copy };
}

/** Arriving on #self-hosted, brings the section's heading into view and focus once it has loaded. */
function useArrival(loaded: boolean) {
  useEffect(() => {
    if (!loaded || window.location.hash !== `#${LICENSE_ANCHOR}`) return;
    const heading = document.getElementById(`${LICENSE_ANCHOR}-title`);
    heading?.scrollIntoView?.();
    heading?.focus();
  }, [loaded]);
}

/** The billing page's part in the section: the plan it shows, and how to load that again. */
export interface PlanShown {
  /** The plan. */
  billing: Billing;
  /** Loads the plan again. */
  reloadPlan: () => void;
}

/** Whether Stripe has still to confirm the plan: one is on sale, or the payment is not settled. */
const unconfirmed = (billing: Billing) => offersPlans(billing) || billing.status === 'incomplete';

/** Whether the person just paid and either the plan or its new key has not arrived. */
const awaiting = (data: Loaded | null, billing: Billing) =>
  Boolean(data?.enabled && justPaid() && (unconfirmed(billing) || !isCurrent(data.included, billing.since)));

/** Everything the self-hosted license section shows and does. */
export function useSelfHostedLicense({ billing, reloadPlan }: PlanShown) {
  const { token } = useAuth();
  const { data, failed, reload } = useLicense(token);
  const { error, leaveFor } = useLeave();
  const pending = awaiting(data, billing);
  const slow = useKeyWait(pending, reload, reloadPlan);
  useArrival(Boolean(data?.enabled));
  const manage = () => (token ? leaveFor(() => licensePortal(token)) : undefined);
  return { data, failed, reload, error, manage, pending, slow };
}

/** The section's state, as its parts take it. */
export type SelfHostedLicenseState = ReturnType<typeof useSelfHostedLicense>;
