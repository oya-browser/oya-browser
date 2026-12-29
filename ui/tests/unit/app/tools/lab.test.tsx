/** Run the entire lab through the public controls with delayed, synthetic browser responses. */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Hub from '@/app/tools/page';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** One outstanding permission keeps the media group pending while other tests return immediately. */
function setup() {
  const pending = Promise.withResolvers<{ state: string }>();
  vi.useFakeTimers();
  vi.stubGlobal('requestAnimationFrame', undefined);
  vi.spyOn(performance, 'now').mockReturnValue(20);
  const writeText = vi.fn().mockResolvedValue(undefined);
  const query = vi.fn().mockReturnValueOnce(pending.promise).mockResolvedValue({ state: 'prompt' });
  const context = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  const info = {
    language: 'en-US',
    languages: ['en-US'],
    userAgent: 'Test 1',
    permissions: { query },
    clipboard: { writeText },
  };
  vi.stubGlobal('navigator', info);
  vi.stubGlobal('OfflineAudioContext', undefined);
  render(<Hub />);
  return { info, pending, query, context, writeText };
}

const button = (name: string) => screen.getByRole('button', { name });

/** Advance the twelve scheduled benchmark passes without reaching the permission deadline. */
async function run(label: string) {
  fireEvent.click(button(label));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(100);
  });
}
describe('combined local run', () => {
  it('finds a reading before a run, reports a miss and clears the search', () => {
    const { query } = setup();
    const search = screen.getByRole('searchbox', { name: 'Find a test or reading' });
    fireEvent.change(search, { target: { value: 'DNS lookup' } });
    expect(screen.getByText('DNS lookup')).toBeTruthy();
    expect(document.querySelectorAll('main h3')).toHaveLength(1);
    fireEvent.change(search, { target: { value: 'unlisted probe' } });
    expect(screen.getByText(/No matching tests/)).toBeTruthy();
    fireEvent.click(button('Clear search'));
    expect(document.querySelectorAll('main h3')).toHaveLength(22);
    expect(query).not.toHaveBeenCalled();
  });
  it('can cancel a partial run and start fresh without a false comparison', async () => {
    const { pending } = setup();
    await run('Run all local tests');
    screen.getByText('21 of 22 complete');
    fireEvent.click(button('Cancel'));
    await act(async () => pending.resolve({ state: 'granted' }));
    expect(screen.getByText('Cancelled · 21 of 22 complete')).toBeTruthy();
    expect(screen.queryByText('Download JSON')).toBeNull();
    await run('Run again');
    screen.getByText('22 of 22 complete');
    fireEvent.click(screen.getByLabelText('Show unavailable only'));
    expect(screen.getByText('Global Privacy Control')).toBeTruthy();
    expect(screen.queryByText('User agent')).toBeNull();
    expect(button('Copy full report')).toBeTruthy();
  });
  it('keeps a cancelled rerun chart free of unlabeled comparison data', async () => {
    const { pending, query } = setup();
    pending.resolve({ state: 'prompt' });
    await run('Run all local tests');
    screen.getByText('22 of 22 complete');
    const delayed = Promise.withResolvers<{ state: string }>();
    query.mockReturnValueOnce(delayed.promise);
    await run('Run again');
    fireEvent.click(button('Cancel'));
    screen.getByText('Cancelled · 21 of 22 complete');
    const chart = screen.getByText('JavaScript batch times').closest('figure')!;
    expect([...chart.querySelectorAll('thead th')].map((cell) => cell.textContent)).toEqual(['Batch', 'This browser']);
    expect(chart.querySelectorAll('polyline')).toHaveLength(1);
    await act(async () => delayed.resolve({ state: 'prompt' }));
    await run('Run again');
    expect(screen.getByText('JavaScript batch times').closest('figure')?.querySelectorAll('polyline')).toHaveLength(2);
  });
  it('starts on demand, reports partial progress, and copies results in catalog order', async () => {
    const { pending, query, context, writeText } = setup();
    expect(query).not.toHaveBeenCalled();
    expect(context).not.toHaveBeenCalled();
    await run('Run all local tests');
    expect(screen.getByText('21 of 22 complete')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Copy report' })).toBeNull();
    fireEvent.click(button('Checking…'));
    expect(query).toHaveBeenCalledTimes(10);
    await act(async () => pending.resolve({ state: 'denied' }));
    expect(screen.getByText('22 of 22 complete')).toBeTruthy();
    await act(async () => {
      fireEvent.click(button('Copy report'));
    });
    expect(screen.getByText('Copied')).toBeTruthy();
    const text = writeText.mock.calls[0][0];
    expect(text).toContain('Camera permission: Denied');
    expect(text).toContain('User agent: Test 1');
    expect(text.indexOf('Browser fingerprint')).toBeLessThan(text.indexOf('WebGL test'));
    expect(text.indexOf('WebRTC and media test')).toBeLessThan(text.indexOf('Browser compatibility'));
  });

  it('filters just the changed field and reverts the comparison after clear', async () => {
    const { pending, info } = setup();
    pending.resolve({ state: 'prompt' });
    await run('Run all local tests');
    screen.getByText('22 of 22 complete');
    info.language = 'sv-SE';
    await run('Run again');
    expect(screen.getByText('1 value changed')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Show changes only'));
    expect(document.querySelectorAll('main dd')).toHaveLength(1);
    expect(document.querySelector('main dd')?.textContent).toBe('Previous runen-USThis browsersv-SE');
    fireEvent.click(button('Clear results'));
    expect(document.activeElement).toBe(button('Run all local tests'));
    expect(screen.queryByText('This browser')).toBeNull();
    expect(screen.queryByText('Show changes only')).toBeNull();
    await run('Run all local tests');
    expect(screen.getByText('22 of 22 complete')).toBeTruthy();
  });

  it('says the full report will be copied when the comparison hides unchanged details', async () => {
    const { pending, info, writeText } = setup();
    pending.resolve({ state: 'prompt' });
    await run('Run all local tests');
    screen.getByText('22 of 22 complete');
    info.language = 'sv-SE';
    await run('Run again');
    fireEvent.click(screen.getByLabelText('Show changes only'));
    await act(async () => {
      fireEvent.click(button('Copy full report'));
    });
    screen.getByText('Copied');
    expect(writeText.mock.calls[0][0]).toContain('User agent: Test 1');
    expect(writeText.mock.calls[0][0]).toContain('Language: sv-SE');
  });

  it('cancels pending work and never repopulates a cleared report', async () => {
    const { pending } = setup();
    await run('Run all local tests');
    screen.getByText('21 of 22 complete');
    fireEvent.click(button('Clear results'));
    await act(async () => pending.resolve({ state: 'granted' }));
    expect(screen.getByRole('status').textContent).toBe('');
    expect(screen.queryByText('Copy report')).toBeNull();
    expect(screen.queryByText(/Camera: Granted/)).toBeNull();
    expect(document.activeElement).toBe(button('Run all local tests'));
  });

  it('treats an unchanged rerun as zero differences and leaves the details available', async () => {
    const { pending } = setup();
    pending.resolve({ state: 'prompt' });
    await run('Run all local tests');
    screen.getByText('22 of 22 complete');
    await run('Run again');
    expect(screen.getByText('0 values changed')).toBeTruthy();
    expect(screen.queryByLabelText('Show changes only')).toBeNull();
    fireEvent.click(button('Browser fingerprint details'));
    expect(screen.getAllByText('Test 1')).toHaveLength(2);
  });
});
