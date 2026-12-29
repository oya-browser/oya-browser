/** Untrusted file data must never change labels, execute markup or leak previews. */
import { describe, expect, it, vi } from 'vitest';
import { importReport, portable } from '@/app/tools/snapshot';
import { summarize, EMPTY } from '@/app/tools/report';
import { CANVAS } from '@/app/tools/catalog';
import { download } from '@/app/tools/transfer';
import { FILE_LIMIT } from '@/app/tools/constants';
const current = { canvas: { values: ['A', 'B', 'C', 'D'] } };
function file(input: unknown) {
  const text = JSON.stringify(input);
  return { size: text.length, text: async () => text } as File;
}
function doc() {
  return portable(current);
}
describe('portable reports', () => {
  it('preserves an unset Do Not Track signal in the reported values and file', () => {
    const privacy = { values: ['Unavailable', 'Not set', 'true', 'false', 'false', 'Yes', 'Yes'] };
    const group = portable({ privacy }).tests[0];
    expect(group.readings[1]).toMatchObject({ id: 'do-not-track', value: 'Not set', outcome: 'recorded' });
  });
  it('ignores incoming labels, preserves IDs and identifies a missing and a changed value', async () => {
    const data = doc();
    const r = data.tests[0].readings.reverse();
    r.pop();
    r[0].label = 'malicious';
    r[0].value = '<b>text</b>';
    const previous = await importReport(file(data), ['canvas']);
    const view = summarize({ ...EMPTY, current, previous }, [CANVAS]);
    expect(view.changed).toBe(1);
    expect(view.missing).toBe(1);
    expect(view.groups[0].rows.at(-1)).toMatchObject({
      label: 'Different pixels',
      prior: '<b>text</b>',
      changed: true,
    });
  });
  it('rejects oversize files before reading their contents', async () => {
    const read = vi.fn();
    await expect(importReport({ size: FILE_LIMIT + 1, text: read } as unknown as File, ['canvas'])).rejects.toThrow();
    expect(read).not.toHaveBeenCalled();
  });
  it.each([
    'wrong version',
    'unknown tool',
    'unknown field',
    'duplicate tool',
    'duplicate reading',
    'control',
    'oversize value',
    'non-text',
    'unexpected trace',
  ])('rejects %s', async (mode) => {
    const input = doc();
    const t = input.tests[0],
      f = t.readings[0];
    if (mode === 'wrong version') input.version++;
    if (mode === 'unknown tool') Object.assign(t, { id: 'constructor' });
    if (mode === 'unknown field') f.id = '__proto__';
    if (mode === 'duplicate tool') input.tests.push(t);
    if (mode === 'duplicate reading') t.readings[1] = f;
    if (mode === 'control') f.value = 'a\n';
    if (mode === 'oversize value') f.value = 'x'.repeat(700);
    if (mode === 'non-text') Object.assign(f, { value: {} });
    if (mode === 'unexpected trace') t.trace = [1];
    await expect(importReport(file(input), ['canvas'])).rejects.toThrow();
  });
  it('rejects files from an unrelated standalone test', async () => {
    await expect(importReport(file(doc()), ['audio'])).rejects.toThrow();
  });
  it('limits chart arrays and round trips actual samples, omitting preview pixels', async () => {
    const data = portable({
      javascript: { values: Array(7).fill('1'), trace: Array(12).fill(1) },
      canvas: { ...current.canvas, preview: { kind: 'canvas', image: { secret: 'hidden' } as unknown as ImageData } },
    });
    expect(JSON.stringify(data)).not.toContain('hidden');
    const input = await importReport(file(data), ['javascript']);
    expect(input.get('javascript')?.trace).toHaveLength(12);
    const js = data.tests.find((t) => t.id === 'javascript')!;
    js.trace![0] = -1;
    await expect(importReport(file(data), ['javascript'])).rejects.toThrow();
    js.trace = Array(50).fill(0);
    await expect(importReport(file(data), ['javascript'])).rejects.toThrow();
  });
  it('revokes a temporary link even if the browser refuses the download', () => {
    const revokeObjectURL = vi.fn();
    const Real = URL;
    vi.stubGlobal(
      'URL',
      Object.assign(class extends Real {}, { revokeObjectURL, createObjectURL: () => 'blob:sample' }),
    );
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {
      throw new Error('blocked');
    });
    try {
      expect(() => download(new Blob(), 'pdf')).toThrow();
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:sample');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
