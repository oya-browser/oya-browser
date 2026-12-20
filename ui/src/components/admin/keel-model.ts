/** Formats measured Keel usage without disguising missing reports as zero or verified keys. */
import { MIN_HOUR_DISPLAY, MS_PER_HOUR, RUNTIME_DECIMALS } from './constants';
import type { KeelSnapshot, KeelUsage } from './keel-types';

/** Counts use a stable locale for compact, readable administrative tables. */
export const keelCount = (count: number) => count.toLocaleString('en-US');

/** Keep the headline, disclosure and table counts in agreement for one reporting installation. */
export function keelTotal(count: number, unit: 'installation' | 'reported ID') {
  return `${keelCount(count)} ${unit}${count === 1 ? '' : 's'}`;
}

/** Very small positive runtimes stay visibly different from measured zero. */
export function runtimeText(milliseconds: number | null): string {
  if (milliseconds === null) return '—';
  const hours = milliseconds / MS_PER_HOUR;
  return hours > 0 && hours < MIN_HOUR_DISPLAY ? '<0.1 h' : `${hours.toFixed(RUNTIME_DECIMALS)} h`;
}

/** Null measurements get an explicit unavailable description for assistive technology. */
export const measuredLabel = (value: number | null, text: string) => (value === null ? 'Not reported' : text);

/** Coverage counts actual daily snapshots, excluding presence-only markers. */
export function coverageText(measured: number, reports: number): string {
  if (!measured) return 'Not reported';
  if (reports === 1) return '1 daily report measured';
  const coverage = `${keelCount(measured)} of ${keelCount(reports)} daily reports`;
  return measured < reports ? `Partial coverage · ${coverage}` : `${coverage} measured`;
}

/** Unknown and mixed instrumentation each explain precisely what the administrator is seeing. */
export function measurementNote(usage: KeelUsage): string {
  if (!usage.runtime_reports && !usage.project_reports)
    return 'Existing reports do not include these measurements. Runtime and project counts are unavailable.';
  if (usage.runtime_reports < usage.reports || usage.project_reports < usage.reports)
    return 'Runtime and project totals include measured reports only. Some reports do not include these measurements.';
  return 'Agent runtime includes tools and approval waits during supervised runs. Concurrent lanes add agent-hours. Idle sessions, verification and automatic commits are excluded.';
}

/** Rank actual daily reporting above check-ins. The combined response is only for older servers. */
export function keelSources(snapshot: KeelSnapshot) {
  const { desktop, legacy } = snapshot;
  if (!desktop || !legacy) return [{ title: 'Reported usage', data: snapshot, desktop: false }];
  const modern = { title: 'Desktop opt-in', data: desktop, desktop: true };
  const older = { title: 'Legacy reports', data: legacy, desktop: false };
  return !desktop.usage.reports && legacy.usage.reports ? [older, modern] : [modern, older];
}
