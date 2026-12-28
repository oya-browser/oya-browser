/** The reviewer requests mail for a server-selected identity, without entering a recipient or exposing the link. */
'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '@/components/auth-provider';
import { Turnstile } from '@/components/auth/turnstile';
import { useTurnstile } from '@/components/auth/use-turnstile';
import { apiUrl } from '@/lib/api';
import { Status } from '@/lib/http-status';

/** Server-rendered entry and recovery state. */
interface Props {
  /** Public Turnstile key for the current deployment. */
  siteKey: string;
  /** A callback failed and the reviewer needs a new link. */
  retry: boolean;
  /** A redeemed link found no connection request in this browser. */
  complete: boolean;
}

/** One second between visible cooldown updates. */
const TICK_MS = 1000;

/** Use a deadline so a background tab can resume immediately after the cooldown. */
function useCooldown() {
  const [until, setUntil] = useState(0);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!until || now >= until) return;
    const timer = window.setTimeout(() => setNow(Date.now()), TICK_MS);
    return () => window.clearTimeout(timer);
  }, [until, now]);
  return {
    seconds: Math.max(0, Math.ceil((until - now) / TICK_MS)),
    wait: (s: number) => {
      const time = Date.now();
      setNow(time);
      setUntil(time + s * TICK_MS);
    },
  };
}

/** A successful request and a throttled one both carry the server's cooldown. */
async function send(token: string) {
  const body = JSON.stringify({ captcha_token: token });
  const res = await fetch(apiUrl('/auth/reviewer/sign-in'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
  });
  if (!res.ok && res.status !== Status.TOO_MANY_REQUESTS) throw new Error('Delivery unavailable');
  const { retryAfter } = await res.json();
  return { accepted: res.ok, retryAfter };
}

/** Keep the result until the next attempt so a cooldown never hides delivery feedback. */
function useDelivery(siteKey: string) {
  const captcha = useTurnstile(siteKey);
  const cooldown = useCooldown();
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'limited' | 'failed'>('idle');
  /** One explicit request attempts delivery and consumes the current captcha token. */
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (captcha.missing || cooldown.seconds || state === 'sending') return;
    setState('sending');
    try {
      const { accepted, retryAfter } = await send(captcha.token);
      cooldown.wait(retryAfter);
      setState(accepted ? 'sent' : 'limited');
    } catch {
      setState('failed');
    } finally {
      captcha.reset();
    }
  }
  return { state, captcha, seconds: cooldown.seconds, submit };
}

/** Delivery state is announced once; the changing countdown stays on the button. */
const messages = {
  idle: 'Email a single-use link to the designated review inbox.',
  sending: 'Requesting a sign-in email…',
  sent: 'Check the review inbox. Open the newest Oya sign-in email in this browser.',
  limited: 'A link was requested recently. Check the review inbox or wait to request another.',
  failed: 'We couldn’t confirm the request. Check your connection and try again.',
};

/** After a link that found no request to answer: the session loading, then how to start again. */
function Completed({ loading }: { /** Whether the session is still being restored. */ loading: boolean }) {
  return (
    <p role="status">
      {loading
        ? 'Loading your session…'
        : 'You’re signed in, but there is no connection request in this browser. Start connecting Oya Browser again from ChatGPT.'}
    </p>
  );
}

/** One primary action covers first delivery and expired or already-used links. */
export function ReviewerForm({ siteKey, retry, complete }: Props) {
  const { user, loading } = useAuth();
  const { state, captcha, seconds, submit } = useDelivery(siteKey);
  if (complete && (loading || user)) return <Completed loading={loading} />;
  return (
    <form onSubmit={submit} className="space-y-5">
      <p role="status">
        {retry && state === 'idle' ? 'This link could not sign you in. Request a new email link.' : messages[state]}
      </p>
      <Turnstile captcha={captcha} />
      <button
        className="btn-primary min-h-11 w-full text-[15px]"
        disabled={captcha.missing || state === 'sending' || seconds > 0}
      >
        {seconds ? `Request again in ${seconds}s` : state === 'sending' ? 'Sending…' : 'Email sign-in link'}
      </button>
    </form>
  );
}
