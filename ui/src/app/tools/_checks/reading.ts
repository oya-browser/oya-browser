/** Keep explanations and stable keys with the measurement they describe. */
import { valueOf, UNAVAILABLE } from './read';
/** A key is unique within its test. Count repeated context and fixed settings separately. */
export function reading(id: string, label: string, unit: string, note: string) {
  return { id, label, unit, note };
}
/** Shared public shape used by reports and their versioned file format. */
export type Reading = ReturnType<typeof reading>;
/** Wrap one lazy read without querying the browser during page rendering. */
export function sensor(id: string, label: string, unit: string, note: string, read: () => unknown) {
  return { ...reading(id, label, unit, note), read };
}
/** Compose independent observations without letting a single denied field discard the rest. */
export function survey(fields: ReturnType<typeof sensor>[]) {
  return { fields, labels: fields.map((f) => f.label), run: () => fields.map((field) => valueOf(field.read)) };
}
/** The browser may report a real zero. Missing or invalid estimates stay unknown. */
export function units(n: number | undefined, unit: string) {
  return n != null && Number.isFinite(n) ? n + ' ' + unit : UNAVAILABLE;
}
/** State the result of a supported browser capability query. */
export const yesNo = (value: boolean) => (value ? 'Yes' : 'No');
