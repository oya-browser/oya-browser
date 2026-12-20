/** Measured zero, tiny positive values and unavailable metrics must remain distinguishable. */
import { describe, expect, it } from 'vitest';
import { coverageText, keelSources, keelTotal, measurementNote, runtimeText } from '@/components/admin/keel-model';
import { KEEL_SNAPSHOT } from './keel-fixture';

describe('Keel measurement display', () => {
  it('labels one reported ID and keeps the plural for zero and larger totals', () => {
    expect(keelTotal(1, 'reported ID')).toBe('1 reported ID');
    expect(keelTotal(0, 'installation')).toBe('0 installations');
    expect(keelTotal(1000, 'installation')).toBe('1,000 installations');
  });

  it('does not replace missing runtime with measured zero', () => {
    expect(runtimeText(null)).toBe('—');
    expect(runtimeText(0)).toBe('0.0 h');
    expect(runtimeText(1000)).toBe('<0.1 h');
    expect(runtimeText(3_600_000)).toBe('1.0 h');
  });

  it('states partial and unavailable measurement coverage', () => {
    expect(measurementNote({ ...KEEL_SNAPSHOT.usage, runtime_reports: 2 })).toContain('measured reports only');
    expect(coverageText(0, 10)).toBe('Not reported');
    expect(coverageText(1, 1)).toBe('1 daily report measured');
    expect(coverageText(2, 3)).toBe('Partial coverage · 2 of 3 daily reports');
    expect(coverageText(3, 3)).toBe('3 of 3 daily reports measured');
    expect(measurementNote(KEEL_SNAPSHOT.usage)).toContain('measured reports only');
    expect(measurementNote({ ...KEEL_SNAPSHOT.usage, runtime_reports: 0, project_reports: 0 })).toContain(
      'Existing reports do not include',
    );
  });
});

describe('Keel daily report priority', () => {
  it.each([
    [0, 0, true],
    [1, 0, true],
    [0, 1, false],
    [1, 5, true],
  ] as const)('uses desktop on ties, with %s desktop and %s legacy reports', (desktop, legacy, first) => {
    const source = (reports: number) => ({ ...KEEL_SNAPSHOT, usage: { ...KEEL_SNAPSHOT.usage, reports } });
    const groups = keelSources({ ...KEEL_SNAPSHOT, desktop: source(desktop), legacy: source(legacy) });
    expect(groups.map((group) => group.desktop)).toEqual([first, !first]);
  });
  it('shows a combined response only once on older servers', () => {
    expect(keelSources(KEEL_SNAPSHOT).map((group) => group.data)).toEqual([KEEL_SNAPSHOT]);
  });
});
