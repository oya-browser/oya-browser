/** Verify local report selection, download lifecycle and file failure recovery through visitor controls. */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, it, expect, vi } from 'vitest';
import { Runner } from '@/app/tools/runner';
import { portable } from '@/app/tools/snapshot';
import { renderPdf } from '@/app/tools/pdf';
import { Chart } from '@/app/tools/chart';
import { FILE_TIMEOUT_MS } from '@/app/tools/constants';

vi.mock('@/app/tools/pdf', () => ({ renderPdf: vi.fn() }));
beforeEach(() => {
  vi.stubGlobal('navigator', { userAgent: 'Current', language: 'en' });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function button(name: string) {
  return screen.getByRole('button', { name });
}
async function setup() {
  render(<Runner id="fingerprint" />);
  fireEvent.click(button('Run test'));
  await screen.findByText('Download JSON');
}
function select(text: () => Promise<string>) {
  fireEvent.change(screen.getByLabelText('Choose Oya JSON'), { target: { files: [{ text, size: 185 }] } });
}
function file() {
  const data = portable({ fingerprint: { values: Array(13).fill('Old') } });
  data.tests[0].readings.splice(1);
  return JSON.stringify(data);
}
it('flags missing keys, preserves both reports after invalid input and removes the comparison on demand', async () => {
  await setup();
  const click = vi.spyOn(HTMLInputElement.prototype, 'click');
  fireEvent.click(button('Compare JSON'));
  expect(click).toHaveBeenCalledOnce();
  select(async () => file());
  expect(await screen.findByText('1 value changed · 12 missing')).toBeTruthy();
  expect(screen.getAllByText('Missing')).toHaveLength(12);
  expect(screen.getByText('Old')).toBeTruthy();
  expect(screen.getByText('Current')).toBeTruthy();
  select(async () => '{');
  expect((await screen.findByRole('alert')).textContent).toContain('matching Oya report');
  expect(screen.getByText('Old')).toBeTruthy();
  fireEvent.click(button('Run again'));
  await screen.findByText('Old');
  fireEvent.click(button('Remove comparison'));
  expect(screen.queryByText('Old')).toBeNull();
});
it('ignores a delayed file after Clear', async () => {
  await setup();
  const pending = Promise.withResolvers<string>();
  select(() => pending.promise);
  fireEvent.click(button('Clear results'));
  await act(async () => pending.resolve(file()));
  expect(screen.queryByText('Old')).toBeNull();
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.queryByText('Download PDF')).toBeNull();
});
/** Monitor the file and its lifetime without writing to the operating system. */
function downloads() {
  const blobs: Blob[] = [];
  const revoke = vi.fn();
  const Real = URL;
  vi.stubGlobal(
    'URL',
    Object.assign(class extends Real {}, {
      revokeObjectURL: revoke,
      createObjectURL: (blob: Blob) => {
        blobs.push(blob);
        return 'blob:result';
      },
    }),
  );
  const save = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  return { blobs, revoke, save };
}
it.each(['JSON', 'PDF'])('restores downloads after stalled %s work and discards its late result', async (kind) => {
  await setup();
  vi.useFakeTimers();
  const { blobs, save } = downloads();
  const read = Promise.withResolvers<string>();
  const pdf = Promise.withResolvers<Blob>();
  if (kind === 'JSON') select(() => read.promise);
  else {
    vi.mocked(renderPdf).mockReturnValueOnce(pdf.promise);
    fireEvent.click(button('Download PDF'));
  }
  expect(button('Download JSON').hasAttribute('disabled')).toBe(true);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(FILE_TIMEOUT_MS);
  });
  expect(screen.getByRole('alert').textContent).toContain('too long');
  expect(screen.getByText('Current')).toBeTruthy();
  expect(button('Download JSON').hasAttribute('disabled')).toBe(false);
  await act(async () => {
    fireEvent.click(button('Download JSON'));
    read.resolve(file());
    pdf.resolve(new Blob(['late PDF']));
  });
  expect(save).toHaveBeenCalledOnce();
  expect(blobs[0].type).toBe('application/json');
  expect(screen.queryByText('Old')).toBeNull();
  expect(screen.queryByRole('alert')).toBeNull();
  expect(vi.getTimerCount()).toBe(0);
});
it('only downloads the current unfiltered report and releases each file URL', async () => {
  await setup();
  const { blobs, revoke, save } = downloads();
  vi.mocked(renderPdf).mockResolvedValueOnce(new Blob(['pdf'], { type: 'application/pdf' }));
  fireEvent.click(screen.getByLabelText('Show unavailable only'));
  expect(screen.queryByText('Current')).toBeNull();
  fireEvent.click(button('Download JSON'));
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  expect(blobs[0].type).toBe('application/json');
  expect(JSON.parse(await blobs[0].text()).tests[0].readings[0].value).toBe('Current');
  fireEvent.click(button('Download PDF'));
  await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
  expect(revoke).toHaveBeenCalledTimes(2);
});
it('discards completed PDF work after a rerun and recovers from a rendering failure', async () => {
  await setup();
  const pdf = Promise.withResolvers<Blob>();
  vi.mocked(renderPdf).mockReturnValueOnce(pdf.promise).mockRejectedValueOnce(new Error('renderer'));
  const make = vi.spyOn(HTMLAnchorElement.prototype, 'click');
  fireEvent.click(button('Download PDF'));
  fireEvent.click(button('Run again'));
  await act(async () => pdf.resolve(new Blob()));
  expect(make).not.toHaveBeenCalled();
  fireEvent.click(button('Download PDF'));
  expect((await screen.findByRole('alert')).textContent).toContain('copy');
  expect(button('Copy results')).toBeTruthy();
});
it('shares a real numeric cursor, comparison trace and accessible table', () => {
  render(<Chart samples={[1, 3, 4]} prior={[2, 5, 6]} compare="Imported report" frames />);
  const range = screen.getByRole('slider', { name: 'Frame sample' });
  fireEvent.change(range, { target: { value: '1' } });
  expect(range.getAttribute('aria-valuetext')).toContain('3 ms');
  expect(screen.getByText('Imported report · 5 ms')).toBeTruthy();
  fireEvent.click(screen.getByText('All 3 samples'));
  expect(screen.getAllByRole('row')).toHaveLength(4);
});
