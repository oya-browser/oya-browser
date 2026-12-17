/**
 * Unit tests for the profile drawer: saving only what changed, pinning,
 * second factors, sign-ins, clone and delete, and the running list.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('@/lib/api-client', async (orig) => ({ ...(await orig<typeof import('@/lib/api-client')>()), api: vi.fn() }));
vi.mock('@/components/dashboard/config', () => ({ desktopSignInUrl: vi.fn() }));

import { api } from '@/lib/api-client';
import PersonaDrawer from '@/components/dashboard/persona-drawer';
import { ToastProvider } from '@/components/dashboard/toast';
import type { BrowserRow, Persona } from '@/components/dashboard/types';

const mockApi = vi.mocked(api);
const persona = {
  id: 'p1',
  name: 'ops',
  isDefault: false,
  createdAt: '2026-01-01T00:00:00Z',
  lastUsedAt: null,
  activeBrowsers: 0,
  maxConcurrent: 2,
  proxy: { geo: 'US' },
  exit: null,
  prefs: null,
  fingerprint: { platform: 'Win32', timezone: 'UTC', locale: 'en-US', screen: '1x1', webgl: 'gpu' },
  mfa: { configured: true, type: 'totp' },
  sites: { mfa: [{ domain: 'a.com', type: 'sms' }], credentials: [{ domain: 'b.com', username: 'bob' }] },
  login: { cookies: 0, sites: [], updatedAt: null },
} as unknown as Persona;

/** A browser running as the persona. */
const browser = (i: number) =>
  ({ id: `b${i}`, name: `browser ${i}`, persona: 'p1', health: 'ok', currentUrl: 'https://x.com' }) as BrowserRow;

/** Renders the drawer for `p` with `browsers` running. */
function setup(p: Persona = persona, browsers: BrowserRow[] = []) {
  const props = { onClose: vi.fn(), onChanged: vi.fn(), onShowBrowsers: vi.fn() };
  render(
    <ToastProvider>
      <PersonaDrawer persona={p} apiKey="k" browsers={browsers} now={Date.now()} {...props} />
    </ToastProvider>,
  );
  return props;
}

describe('PersonaDrawer', () => {
  beforeEach(() =>
    mockApi.mockImplementation(async (path: string) =>
      path === '/proxies'
        ? { proxies: [{ id: 'x1', label: 'home', geo: 'US', assigned: 0, maxPersonas: 1 }] }
        : path === '/personas/options'
          ? { platforms: ['Win32'], timezones: {}, locales: { Win32: ['en-US', 'ja-JP'] } }
          : {},
    ),
  );
  afterEach(cleanup);

  it('saves only the guidance, reloads it, and confirms a blank edit clears it', async () => {
    let agentInstructions = 'Summarize first';
    mockApi.mockImplementation(async (path, opts) => {
      if (path !== '/personas/p1') return {};
      if (opts.method === 'PUT') agentInstructions = (opts.body as { agentInstructions: string }).agentInstructions;
      return { id: 'p1', agentInstructions };
    });
    const { onChanged } = setup();
    const field = await screen.findByDisplayValue('Summarize first');
    await userEvent.type(field, '{Enter}Include totals');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalledOnce());
    expect(mockApi).toHaveBeenCalledWith('/personas/p1', {
      signal: expect.any(AbortSignal),
      key: 'k',
      method: 'PUT',
      body: { agentInstructions: 'Summarize first\nInclude totals' },
    });
    cleanup();
    setup();
    const loaded = await screen.findByDisplayValue(/Include totals/);
    await userEvent.clear(loaded);
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(agentInstructions).toBe(''));
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('retains a failed or unacknowledged draft until Save receives confirmation', async () => {
    let writes = 0;
    mockApi.mockImplementation(async (path, opts) => {
      if (path !== '/personas/p1') return {};
      if (opts.method !== 'PUT') return { id: 'p1', agentInstructions: 'Draft' };
      writes++;
      if (writes === 1) throw new Error('Offline');
      return writes === 2 ? { id: 'p1' } : { id: 'p1', ...(opts.body as object) };
    });
    const { onChanged } = setup();
    const field = await screen.findByDisplayValue('Draft');
    await userEvent.type(field, ' notes');
    const save = screen.getByRole('button', { name: 'Save' });
    await userEvent.click(save);
    expect(await screen.findByText(/Could not reach/)).toBeTruthy();
    await userEvent.click(save);
    expect(await screen.findByText(/could not confirm/)).toBeTruthy();
    expect(onChanged).not.toHaveBeenCalled();
    expect(screen.getByDisplayValue('Draft notes')).toBeTruthy();
    await userEvent.click(save);
    await waitFor(() => expect(onChanged).toHaveBeenCalledOnce());
  });

  it('preserves an edit during renewal and saves it with the new credential', async () => {
    mockApi.mockImplementation(async (path, opts) => {
      if (path !== '/personas/p1') return {};
      return { id: 'p1', agentInstructions: 'Before', ...(opts.body as object) };
    });
    const view = (key: string) => (
      <ToastProvider>
        <PersonaDrawer
          persona={persona}
          apiKey={key}
          projectId="same"
          browsers={[]}
          now={0}
          onClose={vi.fn()}
          onChanged={vi.fn()}
          onShowBrowsers={vi.fn()}
        />
      </ToastProvider>
    );
    const { rerender } = render(view('one'));
    await userEvent.type(await screen.findByDisplayValue('Before'), ' renewal');
    rerender(view('new'));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Saved')).toBeTruthy();
    expect(mockApi).toHaveBeenCalledWith(
      '/personas/p1',
      expect.objectContaining({
        method: 'PUT',
        key: 'new',
        body: { agentInstructions: 'Before renewal' },
      }),
    );
  });

  it('releases a stalled save on the SDK deadline and preserves the draft for retry', async () => {
    const timeout = new AbortController();
    const deadline = vi
      .spyOn(AbortSignal, 'timeout')
      .mockReturnValueOnce(timeout.signal)
      .mockReturnValueOnce(timeout.signal);
    let stalled = true;
    mockApi.mockImplementation(async (path, opts) => {
      if (path !== '/personas/p1') return {};
      if (opts.method === 'PUT' && stalled)
        return new Promise((_, reject) => opts.signal?.addEventListener('abort', () => reject(opts.signal?.reason)));
      return { id: 'p1', agentInstructions: 'Draft', ...(opts.body as object) };
    });
    try {
      const { onChanged } = setup();
      await userEvent.type(await screen.findByDisplayValue('Draft'), ' changes');
      await userEvent.click(screen.getByRole('button', { name: 'Save' }));
      expect(screen.getByText('Saving…')).toBeTruthy();
      timeout.abort(new DOMException('Timed out', 'TimeoutError'));
      const save = await screen.findByRole('button', { name: 'Save' });
      expect(onChanged).not.toHaveBeenCalled();
      expect(screen.getByDisplayValue('Draft changes')).toBeTruthy();
      stalled = false;
      await userEvent.click(save);
      await waitFor(() => expect(onChanged).toHaveBeenCalledOnce());
    } finally {
      deadline.mockRestore();
    }
  });

  it('never shows a previous project draft or a late reply on a different profile', async () => {
    const late = Promise.withResolvers<object>();
    mockApi.mockImplementation(async (path, opts) => {
      if (path === '/personas/p2') return late.promise;
      if (path === '/personas/p1') return { id: 'p1', agentInstructions: opts.key };
      return {};
    });
    const view = (apiKey: string, id: string) => (
      <ToastProvider>
        <PersonaDrawer
          persona={{ ...persona, id }}
          apiKey={apiKey}
          browsers={[]}
          now={0}
          onClose={vi.fn()}
          onChanged={vi.fn()}
          onShowBrowsers={vi.fn()}
        />
      </ToastProvider>
    );
    const { rerender } = render(view('First', 'p1'));
    await userEvent.type(await screen.findByDisplayValue('First'), ' draft');
    rerender(view('Second', 'p1'));
    expect(screen.queryByDisplayValue('First draft')).toBeNull();
    expect(await screen.findByDisplayValue('Second')).toBeTruthy();
    rerender(view('Second', 'p2'));
    rerender(view('Third', 'p1'));
    late.resolve({ id: 'p2', agentInstructions: 'Late' });
    expect(await screen.findByDisplayValue('Third')).toBeTruthy();
    expect(screen.queryByDisplayValue('Late')).toBeNull();
  });

  it('disables the field if the server cannot provide existing guidance', async () => {
    setup();
    expect(await screen.findByText(/instructions are unavailable/)).toBeTruthy();
    expect((screen.getByLabelText(/Agent instructions/) as HTMLTextAreaElement).disabled).toBe(true);
  });

  it('asks before changing the language, and cancelling saves nothing', async () => {
    setup();
    await userEvent.selectOptions(
      screen.getByLabelText('Language'),
      await screen.findByRole('option', { name: 'Japanese (Japan)' }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText("Change this profile's language to Japanese (Japan)?")).toBeTruthy();
    expect(screen.getByText(/ask you to verify again/)).toBeTruthy();
    await userEvent.click(screen.getAllByRole('button', { name: 'Cancel' }).at(-1)!);
    expect(
      mockApi.mock.calls.some(([p, o]) => p === '/personas/p1' && (o as { method?: string })?.method === 'PUT'),
    ).toBe(false);
  });

  it('saves the new language once confirmed', async () => {
    const { onChanged } = setup();
    await userEvent.selectOptions(
      screen.getByLabelText('Language'),
      await screen.findByRole('option', { name: 'Japanese (Japan)' }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Change language' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(mockApi).toHaveBeenCalledWith('/personas/p1', {
      signal: expect.any(AbortSignal),
      key: 'k',
      method: 'PUT',
      body: { locale: 'ja-JP' },
    });
  });

  it('says so when a profile speaks a language other than English', () => {
    setup({ ...persona, fingerprint: { ...persona.fingerprint, locale: 'ja-JP' } } as Persona);
    expect(screen.getByText(/This profile speaks Japanese \(Japan\)/)).toBeTruthy();
  });

  it('renders nothing without a persona', () => {
    render(
      <ToastProvider>
        <PersonaDrawer
          persona={null}
          apiKey="k"
          browsers={[]}
          now={0}
          onClose={vi.fn()}
          onChanged={vi.fn()}
          onShowBrowsers={vi.fn()}
        />
      </ToastProvider>,
    );
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('enables Save only once something saveable changed, and saves it', async () => {
    const { onChanged } = setup();
    const save = screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    await userEvent.clear(screen.getByLabelText('Proxy geo hint'));
    await userEvent.type(screen.getByLabelText('Proxy geo hint'), 'de');
    await userEvent.click(save);
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(mockApi).toHaveBeenCalledWith('/personas/p1', {
      signal: expect.any(AbortSignal),
      key: 'k',
      method: 'PUT',
      body: { proxy: { geo: 'DE' } },
    });
    expect(screen.getByText('Saved')).toBeTruthy();
  });

  it('pins the persona to a proxy it offers', async () => {
    setup();
    await userEvent.selectOptions(
      screen.getByLabelText('Exit proxy'),
      await screen.findByRole('option', { name: /^home/ }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Apply' }));
    await waitFor(() =>
      expect(mockApi).toHaveBeenCalledWith('/personas/p1/proxy', { key: 'k', method: 'PUT', body: { proxyId: 'x1' } }),
    );
  });

  it('removes the default factor and a per-site factor separately', async () => {
    setup();
    const [all, site] = screen.getAllByRole('button', { name: 'Remove' });
    await userEvent.click(all);
    await waitFor(() => expect(mockApi).toHaveBeenCalledWith('/personas/p1/mfa', { key: 'k', method: 'DELETE' }));
    await userEvent.click(site);
    await waitFor(() =>
      expect(mockApi).toHaveBeenCalledWith('/personas/p1/mfa?domain=a.com', { key: 'k', method: 'DELETE' }),
    );
  });

  it('stores a factor and empties the draft even when storing fails', async () => {
    mockApi.mockImplementation(async (path: string) => {
      if (path === '/personas/p1/mfa') throw new Error('Bad seed');
      return { proxies: [] };
    });
    setup();
    const store = screen.getByRole('button', { name: 'Store factor' }) as HTMLButtonElement;
    expect(store.disabled).toBe(true);
    await userEvent.type(screen.getByLabelText('Secret'), 'SEED');
    await userEvent.click(store);
    expect(await screen.findByText('Bad seed')).toBeTruthy();
    expect((screen.getByLabelText('Secret') as HTMLInputElement).value).toBe('');
  });

  it('stores a sign-in once all three fields are filled, then clears them', async () => {
    setup();
    const store = screen.getByRole('button', { name: 'Store sign-in' }) as HTMLButtonElement;
    await userEvent.type(screen.getByLabelText('Site'), 'c.com');
    await userEvent.type(screen.getByLabelText('Username'), 'amy');
    expect(store.disabled).toBe(true);
    await userEvent.type(screen.getByLabelText('Password'), 'pw');
    await userEvent.click(store);
    await waitFor(() => expect((screen.getByLabelText('Site') as HTMLInputElement).value).toBe(''));
    expect(mockApi).toHaveBeenCalledWith('/personas/p1/credentials', {
      key: 'k',
      method: 'PUT',
      body: { domain: 'c.com', username: 'amy', password: 'pw' },
    });
  });

  it('removes a stored sign-in by its domain', async () => {
    setup();
    await userEvent.click(screen.getAllByRole('button', { name: 'Remove' })[2]);
    await waitFor(() =>
      expect(mockApi).toHaveBeenCalledWith('/personas/p1/credentials?domain=b.com', { key: 'k', method: 'DELETE' }),
    );
  });

  it('clones into a new identity and says so', async () => {
    mockApi.mockImplementation(async (path: string) =>
      String(path).endsWith('/clone') ? { name: 'ops 2' } : { proxies: [] },
    );
    setup();
    await userEvent.click(screen.getByRole('button', { name: 'Clone as new profile' }));
    expect(await screen.findByText('Created ops 2, same kind of device, new identity')).toBeTruthy();
  });

  it('deletes only after confirming, then closes', async () => {
    const { onClose } = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    const confirm = screen.getByRole('dialog', { name: 'Delete ops?' });
    await userEvent.click(within(confirm).getByRole('button', { name: 'Delete persona' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mockApi).toHaveBeenCalledWith('/personas/p1', { key: 'k', method: 'DELETE' });
  });

  it('will not delete while its browsers run', () => {
    setup(persona, [browser(1)]);
    expect((screen.getByRole('button', { name: 'Delete' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('lists a handful of running browsers and links to the rest', async () => {
    const { onShowBrowsers } = setup(persona, [1, 2, 3, 4, 5, 6, 7, 8].map(browser));
    expect(screen.getByText('browser 6')).toBeTruthy();
    expect(screen.queryByText('browser 7')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'and 2 more, show in fleet' }));
    expect(onShowBrowsers).toHaveBeenCalledWith('p1');
  });

  it('asks for nothing before the console has a key, so a keyless 401 cannot sign a HIPAA screen out', () => {
    mockApi.mockClear();
    render(
      <ToastProvider>
        <PersonaDrawer
          persona={null}
          apiKey=""
          browsers={[]}
          now={Date.now()}
          onClose={vi.fn()}
          onChanged={vi.fn()}
          onShowBrowsers={vi.fn()}
        />
      </ToastProvider>,
    );
    expect(mockApi).not.toHaveBeenCalled();
  });
});
