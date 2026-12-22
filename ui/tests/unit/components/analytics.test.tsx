/**
 * Unit tests for the analytics component: tagged clicks count on public pages
 * once the library has loaded, the console is never listened on, and nobody is
 * forgotten before the session is known.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, waitFor } from '@testing-library/react';

let pathname = '/';
vi.mock('next/navigation', () => ({ usePathname: () => pathname }));
/** The session the component sees. */
let session: { user: { id: string } | null; loading: boolean } = { user: null, loading: false };
vi.mock('@/components/auth-provider', () => ({ useAuth: () => session }));
/** Records who the person is said to be. */
const identified = vi.fn();
/** Records when the person is forgotten. */
const forgotten = vi.fn();
const trackedClick = vi.fn();
/** A pageview proves that the asynchronous analytics-ready render has committed. */
const trackedPageview = vi.fn();
vi.mock('@/lib/analytics', () => ({
  init: async () => {},
  pageview: () => trackedPageview(),
  identify: (id: string) => identified(id),
  reset: () => forgotten(),
  trackedClick: (target: EventTarget | null) => trackedClick(target),
}));

const { Analytics } = await import('@/components/analytics');

/** Renders the component on `path`, waits for the library, and clicks the page. */
async function clickOn(path: string) {
  pathname = path;
  const view = render(<Analytics posthogKey="phc_test" host="https://ph.example.test" />);
  await waitFor(() => expect(trackedPageview).toHaveBeenCalled());
  document.body.click();
  view.unmount();
}

describe('Analytics', () => {
  beforeEach(() => {
    trackedClick.mockClear();
    trackedPageview.mockClear();
  });

  it('counts clicks on a public page', async () => {
    await clickOn('/');
    expect(trackedClick).toHaveBeenCalledTimes(1);
  });

  it('never listens for clicks on the console', async () => {
    await clickOn('/dashboard');
    expect(trackedClick).not.toHaveBeenCalled();
  });

  it('forgets nobody while the session is being restored, and does once it is known to be signed out', async () => {
    forgotten.mockClear();
    session = { user: null, loading: true };
    const element = () => <Analytics posthogKey="phc_test" host="https://ph.example.test" />;
    const view = render(element());
    await waitFor(() => expect(trackedPageview).toHaveBeenCalled());
    expect(forgotten).not.toHaveBeenCalled();
    session = { user: null, loading: false };
    view.rerender(element());
    expect(forgotten).toHaveBeenCalledTimes(1);
  });

  it('never records an admin in a "Login as" as the customer', async () => {
    session = { user: { id: 'customer-1' }, loading: false };
    sessionStorage.setItem('oya_impersonation', JSON.stringify({ token: 't', email: 'c@example.com' }));
    await clickOn('/dashboard');
    expect(identified).not.toHaveBeenCalled();
    sessionStorage.removeItem('oya_impersonation');
    trackedPageview.mockClear();
    await clickOn('/dashboard');
    expect(identified).toHaveBeenCalledWith('customer-1');
  });
});
