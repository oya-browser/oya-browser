/** Reviewer link requests expose only delivery status and keep the inbox and callback fixed on the server. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ReviewerForm } from '@/app/reviewer/sign-in/reviewer-form';

const auth = { user: null as object | null, loading: false };
vi.mock('@/components/auth-provider', () => ({ useAuth: () => auth }));
afterEach(() => {
  cleanup();
  Object.assign(auth, { user: null, loading: false });
  vi.unstubAllGlobals();
});

describe('reviewer sign-in', () => {
  it('sends no address or redirect and disables repeat delivery during the cooldown', async () => {
    const post = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ retryAfter: 60 }) });
    vi.stubGlobal('fetch', post);
    render(<ReviewerForm siteKey="" retry={false} complete={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Email sign-in link' }));
    expect(await screen.findByText(/Check the review inbox/)).toBeTruthy();
    expect(JSON.parse(post.mock.calls[0][1].body)).toEqual({ captcha_token: '' });
    expect(screen.getByRole('button').hasAttribute('disabled')).toBe(true);
  });

  it('lets a reviewer retry an expired link and reports a failed request', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    render(<ReviewerForm siteKey="" retry complete={false} />);
    expect(screen.getByText(/Request a new email link/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button'));
    expect(await screen.findByText(/couldn’t confirm the request/)).toBeTruthy();
    expect(screen.getByRole('button').hasAttribute('disabled')).toBe(false);
  });

  it('never offers the email form while a redeemed link is still loading its session', () => {
    auth.loading = true;
    render(<ReviewerForm siteKey="" retry={false} complete />);
    expect(screen.getByRole('status').textContent).toBe('Loading your session…');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('sends a signed-in reviewer with no connection request back to ChatGPT to start again', () => {
    auth.user = {};
    render(<ReviewerForm siteKey="" retry={false} complete />);
    expect(screen.getByRole('status').textContent).toMatch(/Start connecting Oya Browser again from ChatGPT/);
    expect(screen.queryByRole('button')).toBeNull();
  });
});
