/** Bounds for local work and browser-provided strings in a copied report. */
/** Keep user-agent and driver strings readable even if a browser extension supplies a huge value. */
export const MAX_LENGTH = 512;
/** One sample measures one second of foreground frames. */
export const SAMPLE_MS = 1000;
/** Stop waiting for animation callbacks in a hidden or stalled tab. */
export const DEADLINE_MS = 2500;
/** Each pixel read contains one byte per RGBA channel. */
export const CHANNELS = 4;
/** An opaque, fully saturated unsigned color component. */
export const FULL = 255;
/** Tiny detached canvases keep resource use independent of the display resolution. */
export const SIZE = 64;
/** Keep list-valued signals small even in the presence of browser overrides. */
export const LIST_LIMIT = 8;
/** Width and height for each of the two Canvas 2D drawings. */
export const TILE = { width: 360, height: 120 };
/** The specimen's positions and stroke widths are constant across runs. */
export const SPECIMEN = {
  x: 66,
  y: 60,
  outer: 42,
  inner: 23,
  offset: 12,
  textX: 128,
  baseline: 76,
  font: 46,
};
/** A 24ms offline audio sample with a single oscillator and a linear envelope. */
export const TONE = { channels: 1, samples: 1152, rate: 48000, frequency: 220, peakAt: 0.008, step: 6 };
/** Decimal precision for comparing rendered audio and fractional CSS pixels. */
export const LEVEL_PLACES = 4;
/** Decimal precision for layout measurements. */
export const PIXEL_PLACES = 2;

/** Generic font metrics use the same text, size and canvas for each family. */
export const TYPE_SAMPLE = { text: 'Oya Browser 0123', size: 32 };
/** Make temporary cookie probes expire even if the tab closes mid-write. */
export const COOKIE_LIFETIME = 60000;
/** A single run samples a bounded number of animation intervals. */
export const FRAME_COUNT = 30;
/** Report longer frames against an approximate 30 Hz budget. */
export const SLOW_MS = 33.33;
/** Higher percentiles highlight occasional long waits. */
export const PERCENTILE = 0.95;
/** Midpoint used for the median and quartiles. */
export const MIDPOINT = 0.5;
/** Bound the numeric workload independently of the machine. */
export const WORK = { batches: 12, size: 4096, passes: 48, step: 1664525, offset: 1013904223 };
/** Keyboard chart values and totals show up to three decimal places. */
export const MS_PLACES = 3;
/** Time zone offsets in January and July illustrate seasonal changes. */
export const SEASON = { january: 0, july: 6, year: 2026 };
