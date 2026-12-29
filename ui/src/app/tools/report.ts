/** Compare two reports by measurement key. File order and visibility filters never change the underlying data. */
import { checkFor, type Reading } from './_checks';
import { type Tool } from './catalog';
import { snapshot, outcome, type Snapshot, type Id, type Results } from './snapshot';
export type { Id };
/** The current run plus one in-memory comparison. */
export interface Report {
  /** Only finished measurements are present. */ current: Results;
  /** Snapshot of the prior run or a validated import. */ previous?: Snapshot;
  /** Keep an imported baseline during reruns until it is removed. */ imported?: boolean;
  /** A new run resets disclosure choices. */ sequence: number;
  /** Filter applied to the view only. */ only?: 'changes' | 'unavailable';
  /** Stop accepting late work while retaining completed results. */ cancelled?: boolean;
  /** Clipboard feedback is scoped to the current report. */ copy?: 'copied' | 'manual';
}
/** Initial rendering never queries browser capabilities. */
export const EMPTY: Report = { current: {}, sequence: 0 };
/** Clear old previews. A cancelled run must not become the next baseline. */
export function begin(report: Report): Report {
  const { imported, cancelled, sequence, current } = report;
  const prior = sequence ? snapshot(current) : undefined;
  const previous = imported || cancelled ? report.previous : prior;
  return { current: {}, sequence: sequence + 1, previous, imported };
}
/** Known settings and repeated screen details give context without inflating the lab count. */
const CONTEXT = new Set([
  'fingerprint.screen-size',
  'fingerprint.pixel-ratio',
  'canvas.drawing-size',
  'audio.sample-rate',
  'audio.samples',
  'frames.intervals',
  'javascript.batches',
]);
/** Align the same ID under the same tool, distinguishing missing baseline values from changes. */
function row(report: Report, id: Id, field: Reading, i: number) {
  const value = report.current[id]?.values[i];
  const prior = report.previous?.get(id)?.values.get(field.id);
  const missing = value !== undefined && !!report.previous && prior === undefined;
  const changed = value !== undefined && prior !== undefined && value !== prior;
  const counted = !CONTEXT.has(id + '.' + field.id);
  const recorded = value !== undefined && outcome(value) === 'recorded';
  return { ...field, value, prior, missing, changed, counted, recorded };
}
/** Shared source for reports, charts and counters. */
function group(report: Report, tool: Tool) {
  const { id } = tool;
  const rows = checkFor(id).fields.map((f, i) => row(report, id, f, i));
  const changed = rows.filter((r) => r.changed).length;
  const missing = rows.filter((r) => r.missing).length;
  const baseline = report.previous?.get(id)?.trace;
  return { tool, rows, result: report.current[id], baseline, changed, missing };
}
/** Every rendered group carries its known metadata. */
export type Group = ReturnType<typeof group>;
/** The unavailable filter uses the same counting rules as the header, including standalone results. */
export function visible(row: Group['rows'][number], only: Report['only'], tool: Id, single: boolean) {
  if (only === 'changes') return row.changed || row.missing;
  if (only === 'unavailable') return !row.recorded && (row.counted || (single && tool === 'fingerprint'));
  return true;
}
/** Clipboard text uses the full current snapshot, even when the view is filtered. */
function forCopy(groups: Group[]) {
  return groups
    .map(({ tool, rows }) => {
      const lines = rows.map(({ label, value }) => label + ': ' + value).join('\n');
      return groups.length === 1 ? lines : tool.title + '\n' + lines;
    })
    .join('\n\n');
}
/** Count only actual measurements. A standalone fingerprint has no duplicate screen test. */
function numbers(groups: Group[]) {
  const rows = groups.flatMap((g) =>
    g.rows.filter((r) => r.counted || (groups.length === 1 && g.tool.id === 'fingerprint')),
  );
  const recorded = rows.filter((r) => r.recorded).length;
  const unavailable = rows.filter((r) => r.value !== undefined && !r.recorded).length;
  const changed = groups.reduce((n, g) => n + g.changed, 0);
  const missing = groups.reduce((n, g) => n + g.missing, 0);
  return { recorded, unavailable, total: rows.length, changed, missing };
}
/** Recalculate progress in catalog order as independent groups complete. */
export function summarize(report: Report, tools: readonly Tool[]) {
  const groups = tools.map((tool) => group(report, tool));
  const completed = groups.filter((g) => g.result).length;
  const done = completed === tools.length;
  const running = report.sequence > 0 && !done && !report.cancelled;
  const compared = done && !!report.previous;
  const text = done ? forCopy(groups) : '';
  return { groups, completed, done, running, compared, ...numbers(groups), text };
}
