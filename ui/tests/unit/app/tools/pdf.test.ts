/** @vitest-environment node */
/** Verify the actual lazy browser renderer and embedded fonts on a full Unicode report. */
import { it, expect } from 'vitest';
import { checkFor } from '@/app/tools/_checks';
import { TOOLS } from '@/app/tools/catalog';
import { renderPdf } from '@/app/tools/pdf';
import { summarize, EMPTY } from '@/app/tools/report';

it('embeds fonts and emits a full multipage report for long browser strings and traces', async () => {
  const current = Object.fromEntries(
    TOOLS.map(({ id }) => [
      id,
      {
        values: checkFor(id).labels.map((label) => (label === 'User agent' ? 'X'.repeat(512) : 'München × Ελληνικά')),
        trace: id === 'frames' ? [16.3, 16.4] : undefined,
      },
    ]),
  );
  const groups = summarize({ ...EMPTY, current }, TOOLS).groups;
  const blob = await renderPdf(groups);
  const bytes = await blob.text();
  expect(blob.type).toBe('application/pdf');
  expect(bytes.startsWith('%PDF-')).toBe(true);
  expect(bytes).toContain('/FontFile');
  expect(bytes.match(/\/Type \/Page\b/g)!.length).toBeGreaterThan(1);
  expect(bytes.trimEnd().endsWith('%%EOF')).toBe(true);
});
