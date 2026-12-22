/**
 * Unit tests for the self-hosted license section: the key a plan includes, the
 * wait for it after paying, and a license once sold by the browser.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { SelfHostedLicense } from '@/components/dashboard/billing/self-hosted-license';
import { getLicense, licensePortal } from '@/lib/api';

vi.mock('@/components/auth-provider', () => ({ useAuth: () => ({ token: 'jwt' }) }));
vi.mock('@/lib/api', () => ({ getLicense: vi.fn(), licensePortal: vi.fn() }));

/** A monthly license for 12 browsers. */
const LICENSE = {
  id: 'L1',
  browsers: 12,
  interval: 'month',
  key: 'KEY-123',
  expiresAt: '2099-01-06T12:00:00Z',
  issuedAt: '2026-11-23T12:00:00Z',
  status: 'active',
  cancelAtPeriodEnd: false,
  renewsAt: '2026-12-23T12:00:00Z',
  previousExpiresAt: null,
};

/** The key a Starter plan includes. */
const INCLUDED = {
  plan: 'starter',
  browsers: 50,
  key: 'PLAN-KEY',
  expiresAt: '2099-01-06T12:00:00Z',
  issuedAt: '2026-12-22T12:00:00Z',
  previousExpiresAt: null,
};

/** Hears the plan being loaded again. */
const reloadPlan = vi.fn();
/** A Starter plan whose period began the day its key was issued. */
const STARTER = { enabled: true, plan: 'starter', canSubscribe: false, since: '2026-12-22T12:00:05Z' };

/** Renders the section with this answer from the server, at this address. */
async function shown(answer: object, search = '', billing = STARTER) {
  window.history.replaceState(null, '', `/dashboard/billing${search}`);
  vi.mocked(getLicense).mockResolvedValue(answer);
  render(<SelfHostedLicense billing={billing} reloadPlan={reloadPlan} />);
  await act(async () => {});
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.useRealTimers();
});

describe('SelfHostedLicense', () => {
  it('shows nothing on a self-hosted server', async () => {
    await shown({ enabled: false });
    expect(screen.queryByText('Self-hosted license')).toBeNull();
  });

  it('with no license, says what runs free and which plans include one, and sells none itself', async () => {
    await shown({ enabled: true, license: null, included: null });
    expect(
      screen.getByText(/5 self-hosted browsers at once run free\. Starter includes a license for 50/),
    ).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows the key a plan includes, how many browsers it covers, and when to swap the old one', async () => {
    await shown({ enabled: true, license: null, included: { ...INCLUDED, previousExpiresAt: '2027-01-06T12:00:00Z' } });
    expect((screen.getByLabelText('License key') as HTMLInputElement).value).toBe('PLAN-KEY');
    expect(screen.getByText(/50 self-hosted browsers at once/)).toBeTruthy();
    expect(screen.getByText(/New key issued/)).toBeTruthy();
  });

  it('says when a plan’s key has stopped, and shows it no more', async () => {
    await shown({ enabled: true, license: null, included: { ...INCLUDED, expiresAt: '2020-01-01T00:00:00Z' } });
    expect(screen.getByText(/Your plan’s key stopped working/)).toBeTruthy();
    expect(screen.queryByLabelText('License key')).toBeNull();
  });

  it('shows a plan’s key and a license sold by the browser side by side', async () => {
    await shown({ enabled: true, license: LICENSE, included: INCLUDED });
    const keys = screen.getAllByLabelText('License key') as HTMLInputElement[];
    expect(keys.map((k) => k.value)).toEqual(['PLAN-KEY', 'KEY-123']);
    expect(screen.getByText(/no longer sold\. Yours keeps its price/)).toBeTruthy();
  });

  it('says a license that could not be loaded still works, and loads it again when asked', async () => {
    window.history.replaceState(null, '', '/dashboard/billing');
    vi.mocked(getLicense).mockRejectedValue(new Error('down'));
    render(<SelfHostedLicense billing={STARTER} reloadPlan={reloadPlan} />);
    expect(await screen.findByText(/Couldn’t load your license/)).toBeTruthy();
    vi.mocked(getLicense).mockResolvedValue({ enabled: true, license: null, included: INCLUDED });
    await act(async () => fireEvent.click(screen.getByText('Try again')));
    expect(screen.getByLabelText('License key')).toBeTruthy();
  });

  it('just paid, shows the key once both it and the plan are there', async () => {
    await shown({ enabled: true, license: null, included: INCLUDED }, '?license=paid');
    expect(screen.getByLabelText('License key')).toBeTruthy();
    expect(screen.queryByText(/Issuing your key/)).toBeNull();
  });

  it('just paid, does not take the last subscription’s key, still in its grace, for the new one', async () => {
    const old = { ...INCLUDED, issuedAt: '2026-11-19T12:00:00Z' };
    await shown({ enabled: true, license: null, included: old }, '?license=paid');
    expect(screen.getByText(/Issuing your key/)).toBeTruthy();
    expect(screen.queryByLabelText('License key')).toBeNull();
  });

  it('just paid, keeps waiting while Stripe has the payment as incomplete, even with a key there', async () => {
    const incomplete = { ...STARTER, plan: 'free', status: 'incomplete', since: '2026-12-01T00:00:00Z' };
    await shown({ enabled: true, license: null, included: INCLUDED }, '?license=paid', incomplete);
    expect(screen.getByText(/Issuing your key/)).toBeTruthy();
  });

  it('just paid, keeps loading the plan while the key came first', async () => {
    vi.useFakeTimers();
    const free = { ...STARTER, plan: 'free', canSubscribe: true, since: '2026-12-01T00:00:00Z' };
    await shown({ enabled: true, license: null, included: INCLUDED }, '?license=paid', free);
    await act(async () => vi.advanceTimersByTime(6000));
    expect(reloadPlan).toHaveBeenCalledTimes(2);
  });

  it('after paying, waits for the key, then says when it is slow', async () => {
    vi.useFakeTimers();
    await shown({ enabled: true, license: null }, '?license=paid');
    expect(screen.getByText(/Issuing your key/)).toBeTruthy();
    await act(async () => vi.advanceTimersByTime(30_000));
    expect(screen.getByText(/Still issuing/)).toBeTruthy();
    expect(vi.mocked(getLicense).mock.calls.length).toBeGreaterThan(1);
  });

  it('shows the key with how to use it, and copies it', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.assign(navigator, { clipboard: { writeText } });
    await shown({ enabled: true, license: LICENSE });
    expect((screen.getByLabelText('License key') as HTMLInputElement).value).toBe('KEY-123');
    expect(screen.getByText(/12 browsers, monthly\. Renews/)).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByText('Copy')));
    expect(writeText).toHaveBeenCalledWith('KEY-123');
    expect(screen.getByText('Copied')).toBeTruthy();
  });

  it('after a renewal says to replace the old key before it stops', async () => {
    await shown({ enabled: true, license: { ...LICENSE, previousExpiresAt: '2027-01-06T12:00:00Z' } });
    expect(screen.getByText(/New key issued/)).toBeTruthy();
  });

  it('says a failed payment issues no new key, and offers to update the card', async () => {
    await shown({ enabled: true, license: { ...LICENSE, status: 'past_due' } });
    expect(screen.getByText(/Your last payment failed/)).toBeTruthy();
    vi.mocked(licensePortal).mockResolvedValue({ url: 'https://stripe.test/p' });
    await act(async () => fireEvent.click(screen.getByText('Update card')));
    expect(licensePortal).toHaveBeenCalledWith('jwt');
  });

  it('once cancelled says when the key stops', async () => {
    await shown({ enabled: true, license: { ...LICENSE, cancelAtPeriodEnd: true, renewsAt: null } });
    expect(screen.getByText(/Cancelled\. Your key works until/)).toBeTruthy();
  });

  it('once the key has expired says so', async () => {
    const ended = { ...LICENSE, status: 'canceled', renewsAt: null, expiresAt: '2020-01-01T00:00:00Z' };
    await shown({ enabled: true, license: ended });
    expect(screen.getByText(/Your key stopped working/)).toBeTruthy();
  });
});
