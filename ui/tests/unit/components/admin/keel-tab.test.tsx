/** Verifies independent loading, missing measurements, safe refresh and credential changes in Keel's real view. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { KeelTab } from '@/components/admin/keel-tab';
import { adminKeel } from '@/lib/api';
import { KEEL_SNAPSHOT } from './keel-fixture';

const auth = { token: 'first-token' as string | null };
vi.mock('@/components/auth-provider', () => ({ useAuth: () => auth }));
vi.mock('@/lib/api', () => ({ adminKeel: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  auth.token = 'first-token';
});

describe('Keel tab', () => {
  const missing = { reports: 0, runtime_reports: 0, project_reports: 0, runtime_ms: null, projects: null, steps: 0 };
  const empty = {
    ...KEEL_SNAPSHOT,
    usage: missing,
    days: [{ ...missing, day: '2026-11-02' }],
    installs: { total: 0, active: 0, list: [] },
    licenses: { total: 0, list: [] },
    latest_report: null,
  };

  it('does not infer desktop participation from legacy installs when no marked report has arrived', async () => {
    vi.mocked(adminKeel).mockResolvedValueOnce({ ...KEEL_SNAPSHOT, desktop: empty, legacy: KEEL_SNAPSHOT });
    render(<KeelTab />);
    expect(await screen.findByText('No participating desktops have reported yet.')).toBeTruthy();
    expect(screen.getByText(/distinct tool requests, including declined commands/)).toBeTruthy();
    expect(screen.getByText(/0 of 30 days with reports/)).toBeTruthy();
    expect(screen.getByText('Latest desktop receipt · Never')).toBeTruthy();
    const [legacy, desktopRegion] = screen.getAllByRole('region');
    expect(legacy.getAttribute('aria-label')).toBe('Legacy reports');
    expect(desktopRegion.getAttribute('aria-label')).toBe('Desktop opt-in');
    expect(within(legacy).getByText('117 installations seen in total.')).toBeTruthy();
    expect(within(legacy).getByLabelText('200').closest('details')).toBeNull();
    expect(within(legacy).getByText('Daily usage').closest('details')).toBeNull();
    expect(within(legacy).getByText('synthetic-license-id').closest('details')?.open).toBe(false);
    expect(within(desktopRegion).queryByText('Daily usage')).toBeNull();
  });

  it('keeps missing measurements and expired receipts visible when neither cohort is active', async () => {
    const row = { ...KEEL_SNAPSHOT.installs.list[0], ...missing };
    const desktop = { ...empty, installs: { total: 1, active: 0, list: [row] }, latest_report: row.last_seen };
    const legacy = { ...desktop, installs: { ...desktop.installs, list: [{ ...row, license_id: 'earlier-id' }] } };
    vi.mocked(adminKeel).mockResolvedValueOnce({ ...KEEL_SNAPSHOT, desktop, legacy });
    render(<KeelTab />);
    expect(await screen.findAllByText('No daily reports in this period.')).toHaveLength(2);
    expect(screen.getAllByText('No reports received in the last 7 days.')).toHaveLength(2);
    expect(screen.getByText('earlier-id')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Legacy reports' })).toBeTruthy();
    expect(screen.getAllByText('1 installation seen in total.')).toHaveLength(2);
    expect(screen.getAllByText('Showing 1 of 1 installation')).toHaveLength(2);
    expect(screen.getAllByText('—').length).toBeGreaterThan(3);
  });

  it('shows the actual covered days even when the legacy cohort is empty', async () => {
    const usage = { ...KEEL_SNAPSHOT.usage, runtime_reports: 2, project_reports: 2 };
    const desktop = { ...KEEL_SNAPSHOT, usage, days: [...empty.days, { day: '2026-11-01', ...usage }] };
    vi.mocked(adminKeel).mockResolvedValueOnce({ ...KEEL_SNAPSHOT, desktop, legacy: empty });
    render(<KeelTab />);
    expect(await screen.findByText(/1 of 30 days with reports.*approval waits/)).toBeTruthy();
    expect(screen.getByText('No reports received yet.')).toBeTruthy();
    expect(screen.queryByText(/Existing reports do not include/)).toBeNull();
    expect(screen.getByText(/No license IDs reported/)).toBeTruthy();
  });

  it('leads with daily usage even when the other source has recent check-ins', async () => {
    const usage = { reports: 0, runtime_reports: 0, project_reports: 0, runtime_ms: null, projects: null, steps: 0 };
    const desktop = { ...KEEL_SNAPSHOT, usage, days: [] };
    vi.mocked(adminKeel).mockResolvedValueOnce({ ...KEEL_SNAPSHOT, desktop, legacy: KEEL_SNAPSHOT });
    render(<KeelTab />);
    expect(await screen.findByText('No daily reports in this period.')).toBeTruthy();
    expect(screen.getByText(/0 of 30 days with reports/)).toBeTruthy();
    expect(screen.queryByText(/Awaiting first/)).toBeNull();
    expect(screen.getByText('Older releases may undercount steps.')).toBeTruthy();
    const [legacy, desktopRegion] = screen.getAllByRole('region');
    expect(legacy.getAttribute('aria-label')).toBe('Legacy reports');
    expect(within(legacy).getByLabelText('1.0 h').closest('details')).toBeNull();
    expect(within(desktopRegion).getByText('No daily reports')).toBeTruthy();
    expect(screen.getByText(/Latest desktop receipt/)).toBeTruthy();
    expect(screen.getAllByLabelText('Not reported').length).toBeGreaterThanOrEqual(3);
  });

  it('shows a reported zero with coverage and clears both cohorts on denied refresh', async () => {
    const usage = { ...KEEL_SNAPSHOT.usage, runtime_ms: 0, steps: 0, projects: 0 };
    const desktop = { ...KEEL_SNAPSHOT, usage };
    vi.mocked(adminKeel)
      .mockResolvedValueOnce({ ...KEEL_SNAPSHOT, desktop, legacy: KEEL_SNAPSHOT })
      .mockRejectedValueOnce(Object.assign(new Error('Access denied'), { code: 'forbidden' }));
    render(<KeelTab />);
    expect(await screen.findAllByText(/1 of 30 days with reports/)).toHaveLength(2);
    const [modern, legacy] = screen.getAllByRole('region');
    expect(modern.getAttribute('aria-label')).toBe('Desktop opt-in');
    expect(within(legacy).getByLabelText('200')).toBeTruthy();
    expect(within(modern).getAllByLabelText('0')).toHaveLength(2);
    expect(screen.getByLabelText('0.0 h')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Refresh Keel usage' }));
    await screen.findByRole('alert');
    expect(screen.queryByText(/Legacy reports/)).toBeNull();
    expect(screen.queryByText(/Latest desktop receipt/)).toBeNull();
  });

  it('keeps a previous snapshot and offers retry when refresh fails', async () => {
    vi.mocked(adminKeel).mockResolvedValueOnce(KEEL_SNAPSHOT).mockRejectedValueOnce(new Error('Offline'));
    render(<KeelTab />);
    expect(await screen.findByText('117 installations seen in total.')).toBeTruthy();
    const refresh = screen.getByRole('button', { name: 'Refresh Keel usage' });
    refresh.focus();
    fireEvent.click(refresh);
    expect(document.activeElement).toBe(refresh);
    expect(refresh.getAttribute('aria-disabled')).toBe('true');
    expect((await screen.findByRole('alert')).textContent).toContain('Couldn’t refresh. Showing data updated');
    expect(document.activeElement).toBe(refresh);
    expect(screen.getByText('117 installations seen in total.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Retry Keel usage' })).toBeTruthy();
  });

  it('shows missing hours as unavailable and describes reported IDs without validity claims', async () => {
    vi.mocked(adminKeel).mockResolvedValue({
      ...KEEL_SNAPSHOT,
      usage: { ...KEEL_SNAPSHOT.usage, runtime_ms: null, projects: null, runtime_reports: 0, project_reports: 0 },
    });
    render(<KeelTab />);
    expect(
      await screen.findByText('These IDs come from reporting installations. Issuance is unverified.'),
    ).toBeTruthy();
    expect(screen.getAllByLabelText('Not reported').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('None reported')).toBeTruthy();
    expect(screen.queryByText('Unlicensed')).toBeNull();
    expect(screen.getByText(/Existing reports do not include these measurements/)).toBeTruthy();
  });

  it('offers retry on an initial failure without inventing headline counts', async () => {
    vi.mocked(adminKeel).mockRejectedValue(new Error('Network unavailable'));
    render(<KeelTab />);
    expect((await screen.findByRole('alert')).textContent).toContain('Keel usage could not be loaded.');
    expect(screen.queryByText('117 installations seen in total.')).toBeNull();
    expect(screen.getByRole('button', { name: 'Retry Keel usage' })).toBeTruthy();
  });

  it('hides old credentials immediately and ignores their delayed response', async () => {
    let oldResponse: (value: unknown) => void = () => {};
    vi.mocked(adminKeel)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            oldResponse = resolve;
          }),
      )
      .mockResolvedValueOnce({ ...KEEL_SNAPSHOT, installs: { ...KEEL_SNAPSHOT.installs, total: 2 } });
    const view = render(<KeelTab />);
    auth.token = 'second-token';
    view.rerender(<KeelTab />);
    expect(await screen.findByText('2 installations seen in total.')).toBeTruthy();
    oldResponse(KEEL_SNAPSHOT);
    await waitFor(() => expect(screen.queryByText('117 installations seen in total.')).toBeNull());
    expect(screen.getByText('2 installations seen in total.')).toBeTruthy();
  });
});
