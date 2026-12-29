/** Keep preview coordinates independent of the visitor's display and pixel ratio. */
/** Plot coordinates are scaled by the SVG viewBox. */
export const PLOT = { width: 360, height: 120, mid: 60, amplitude: 48, inset: 12 };
/** Keep one stroke width for all result illustrations. */
export const STROKE = 1.5;
/** Center the display outlines in the drawing area. */
export const HALF = 0.5;

/** Keep a local file below one megabyte before any decoding work. */
export const FILE_LIMIT = 1_048_576;
/** Allow time for the first PDF module load, then restore file actions without losing the report. */
export const FILE_TIMEOUT_MS = 30_000;
/** Lab files are a deliberately closed interchange format. */
export const VERSION = 1;
/** Reject out-of-range chart coordinates even when the JSON number is finite. */
export const MAX_SAMPLE_MS = 60000;
/** Export readable JSON without embedding images or browser-specific metadata. */
export const INDENT = 2;
/** Chart coordinates leave the axes clear of the sampled trace. */
export const CHART = { width: 360, height: 124, precision: 3 };
/** Use points for local PDF layout. */
export const PAPER = {
  margin: 34,
  font: 10,
  heading: 19,
  footer: 9,
  column: 118,
  label: 132,
  trace: 3,
  wrap: 22,
  top: 14,
  bottom: 6,
};
