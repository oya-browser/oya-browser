/** Exercise visitor interactions through the client runner and stub only browser APIs. */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Runner } from '@/app/tools/runner';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Provide a clipboard without touching the developer’s clipboard or the real navigator prototype. */
function environment(writeText = vi.fn().mockResolvedValue(undefined)) {
  const info = { webdriver: false, language: 'en-CA', userAgent: 'Example/1', clipboard: { writeText } };
  vi.stubGlobal('navigator', info);
  return info;
}

/** What a visitor sees, in the same order they can copy it. */
function report() {
  return [...document.querySelectorAll('dl div')].map((row) => [
    row.querySelector('dt span')?.textContent,
    row.querySelector('dd span:last-child')?.lastChild?.textContent ?? row.querySelector('dd')?.textContent,
  ]);
}

/** Exercise successful runs with the actual UI controls. */
async function run(label = 'Run test') {
  fireEvent.click(screen.getByRole('button', { name: label }));
  return screen.findByRole('button', { name: 'Copy results' });
}

describe('local browser checks', () => {
  it('reads only on demand, preserves false, and allows repeating a fresh snapshot', async () => {
    const info = environment();
    const read = vi.fn(() => info.language);
    Object.defineProperty(info, 'userAgent', { get: read });
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    render(<Runner id="fingerprint" />);
    expect(read).not.toHaveBeenCalled();
    const trigger = screen.getByRole('button', { name: 'Run test' });
    trigger.focus();
    await run();
    expect(document.activeElement).toBe(trigger);
    expect(report()).toContainEqual(['WebDriver', 'false']);
    info.language = 'sv-SE';
    await run('Run again');
    expect(report()).toContainEqual(['Language', 'sv-SE']);
    expect(screen.getByText('Language').closest('dt')?.nextElementSibling?.textContent).toBe(
      'Previous runen-CAThis browsersv-SE',
    );
    expect(read).toHaveBeenCalledTimes(2);
    expect(fetcher).not.toHaveBeenCalled();
    expect(info.clipboard.writeText).not.toHaveBeenCalled();
  });

  it('renders long values as bounded plain text and distinguishes denial from absence', async () => {
    const info = environment();
    info.userAgent = '<b>Example</b>\n' + 'x'.repeat(2000);
    Object.defineProperty(info, 'language', {
      get() {
        throw new DOMException('private', 'SecurityError');
      },
    });
    Object.defineProperty(info, 'webdriver', { value: undefined });
    render(<Runner id="fingerprint" />);
    await run();
    expect(report()).toContainEqual(['Language', 'Blocked']);
    expect(report()).toContainEqual(['WebDriver', 'Unavailable']);
    expect(report()[0][1]).toMatch(/^<b>Example<\/b> x+…$/);
    expect(report()[0][1]?.length).toBeLessThan(600);
    expect(document.querySelector('b')).toBeNull();
    expect(document.body.textContent).not.toContain('private');
  });

  it('checks API presence without opening sockets, running code or starting workers', async () => {
    const worker = vi.fn();
    const socket = vi.fn();
    const instantiate = vi.fn();
    vi.stubGlobal('Worker', worker);
    vi.stubGlobal('WebSocket', socket);
    vi.stubGlobal('WebAssembly', { instantiate });
    const context = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
      throw new DOMException('No canvas', 'NotAllowedError');
    });
    render(<Runner id="compatibility" />);
    expect(context).not.toHaveBeenCalled();
    await run();
    expect(report()).toEqual([
      ['Canvas 2D', 'Blocked'],
      ['WebAssembly', 'Available'],
      ['Web Workers', 'Available'],
      ['WebSockets', 'Available'],
    ]);
    for (const api of [worker, socket, instantiate]) expect(api).not.toHaveBeenCalled();
    vi.stubGlobal('Worker', undefined);
    context.mockReturnValue(null);
    await run('Run again');
    expect(report()).toContainEqual(['Web Workers', 'Unavailable']);
    expect(report()).toContainEqual(['Canvas 2D', 'Unavailable']);
  });

  it('copies the displayed rows only when requested and clears the confirmation on rerun', async () => {
    const info = environment();
    render(<Runner id="fingerprint" />);
    fireEvent.click(await run());
    expect(await screen.findByText('Copied')).toBeTruthy();
    expect(info.clipboard.writeText).toHaveBeenCalledWith(
      report()
        .map((row) => row.join(': '))
        .join('\n'),
    );
    await run('Run again');
    expect(screen.queryByText('Copied')).toBeNull();
  });

  it('provides the same selectable text when clipboard access is denied', async () => {
    const info = environment(vi.fn().mockRejectedValue(new Error('denied')));
    render(<Runner id="fingerprint" />);
    fireEvent.click(await run());
    const fallback = (await screen.findByRole('textbox')) as HTMLTextAreaElement;
    expect(fallback.readOnly).toBe(true);
    expect(fallback.value).toBe(info.clipboard.writeText.mock.calls[0][0]);
    fallback.focus();
    expect(fallback.selectionEnd).toBe(fallback.value.length);
    await run('Run again');
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('ignores a clipboard reply that arrives after a new run', async () => {
    const pending = Promise.withResolvers<void>();
    const info = environment(vi.fn(() => pending.promise));
    render(<Runner id="fingerprint" />);
    fireEvent.click(await run());
    info.language = 'es';
    await run('Run again');
    await act(async () => pending.resolve());
    expect(screen.queryByText('Copied')).toBeNull();
    expect(report()).toContainEqual(['Language', 'es']);
  });
});
