/** A portable snapshot contains current scalar readings and short measured traces, never canvas pixels. */
import { checkFor, MAX_LENGTH, FRAME_COUNT, WORK, type Measurement } from './_checks';
import { TOOLS, type Tool } from './catalog';
import { FILE_LIMIT, MAX_SAMPLE_MS, VERSION } from './constants';
/** The only accepted namespace for a group of readings. */
export type Id = Tool['id'];
/** Internal baseline with bounded keyed values, never file-supplied labels or HTML. */
type Saved = {
  /** Present measurements indexed by stable reading ID. */ values: Map<string, string>;
  /** Optional chart series. */ trace?: number[];
};
/** A single-test file can also be compared on the combined page. */
export type Snapshot = Map<Id, Saved>;
/** Latest group measurements being collected. */
export type Results = Partial<Record<Id, Measurement>>;
/** Preserve ordinary negative answers separately from access failures. */
export function outcome(value: string) {
  if (value === 'Blocked') return 'blocked';
  if (value === 'Timed out') return 'timeout';
  if (value === 'Could not verify rendering') return 'failed';
  return value === 'Unavailable' ? 'unavailable' : 'recorded';
}
/** Images remain scoped to the live report, including when replacing a previous run. */
export function snapshot(results: Results) {
  const saved: Snapshot = new Map();
  for (const { id } of TOOLS) {
    const data = results[id];
    if (!data) continue;
    const values = new Map(checkFor(id).fields.map((f, i) => [f.id, data.values[i]]));
    saved.set(id, { values, trace: data.trace });
  }
  return saved;
}
/** Build a self-describing file useful outside the app too. */
export function portable(results: Results) {
  const tests = Array.from(snapshot(results), ([id, { values, trace }]) => {
    const readings = checkFor(id).fields.map(({ id, label, unit }) => {
      const value = values.get(id)!;
      return { id, label, unit, value, outcome: outcome(value) };
    });
    return { id, readings, trace };
  });
  return { format: 'oya-browser-lab', version: VERSION, tests };
}
/** Only known keys are consumed, and malformed data never partially updates the page. */
function valid(ok: unknown): asserts ok {
  if (!ok) throw new Error('Invalid Oya report');
}
/** Narrow arbitrary JSON without spreading or assigning untrusted keys. */
function record(value: unknown): asserts value is Record<string, unknown> {
  valid(value && typeof value === 'object' && !Array.isArray(value));
}
/** Limit chart length and reject strings, infinities and numbers outside the possible time window. */
function traceFor(id: Id, data: unknown) {
  if (data === undefined) return;
  const count = id === 'frames' ? FRAME_COUNT : id === 'javascript' ? WORK.batches : 0;
  valid(count && Array.isArray(data) && data.length === count);
  valid(data.every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= MAX_SAMPLE_MS));
  return data as number[];
}
/** Treat each text field as a single bounded line of plain text. */
function readField(data: unknown, allowed: Set<string>, values: Saved['values']) {
  record(data);
  const { id, value } = data;
  valid(typeof id === 'string' && allowed.delete(id));
  valid(typeof value === 'string' && value.trim() && value.length <= MAX_LENGTH + 1 && !/[\p{Cc}\p{Cf}]/u.test(value));
  values.set(id, value);
}
/** Reject duplicate groups and unknown IDs before retaining any values. */
function readGroup(data: unknown, saved: Snapshot) {
  record(data);
  const id = TOOLS.find((t) => t.id === data.id)?.id;
  valid(id && !saved.has(id));
  const allowed = new Set(checkFor(id).fields.map((f) => f.id));
  valid(Array.isArray(data.readings) && data.readings.length && data.readings.length <= allowed.size);
  const values = new Map<string, string>();
  for (const item of data.readings) readField(item, allowed, values);
  saved.set(id, { values, trace: traceFor(id, data.trace) });
}
/** Decode only after checking the file size. */
async function parse(file: File) {
  valid(file.size > 0 && file.size <= FILE_LIMIT);
  const root: unknown = JSON.parse(await file.text());
  record(root);
  valid(root.format === 'oya-browser-lab' && root.version === VERSION);
  valid(Array.isArray(root.tests) && root.tests.length <= TOOLS.length);
  return root.tests;
}
/** Reject unrelated single-test reports while allowing partial overlap in the lab. */
export async function importReport(file: File, ids: Id[]) {
  const saved: Snapshot = new Map();
  for (const test of await parse(file)) readGroup(test, saved);
  valid(ids.some((id) => saved.has(id)));
  return saved;
}
