/** The runner's only entry point to browser APIs. Importing the page takes no measurements. */
import type { Tool } from '../catalog';
import { failure, valueOf, UNAVAILABLE } from './read';
import { graphics } from './webgl';
import { canvasTest } from './canvas';
import { audioTest } from './audio';
import { displayTest } from './display';
import { mediaTest } from './media';
import { SIGNALS } from './profile';
import { survey, type Reading } from './reading';
import * as core from './standard';
import { PREFERENCES, CSS as SYNTAX } from './appearance';
import { CODECS } from './codecs';
import { INPUT, LOCALE } from './environment';
import { NETWORK, TIMING, timing } from './network';
import { COOKIES, cookies, STORAGE, storage } from './persistence';
import { PERMISSIONS, permissions, PRIVACY, privacy } from './privacy';
import { FONTS, fontMetrics, GRAPHICS as LIMITS, graphicsLimits } from './rendering';
import { FRAMES, JAVASCRIPT, framePacing, javascriptSpeed } from './benchmarks';
import type { Measurement } from './measurement';
export type { Measurement, Preview, Dimensions } from './measurement';

/** Presence checks avoid worker startup, executable code and external connections. */
const FEATURES = {
  'Canvas 2D': () => !!document.createElement('canvas').getContext('2d'),
  WebAssembly: () => typeof window.WebAssembly?.instantiate === 'function',
  'Web Workers': () => typeof window.Worker === 'function',
  WebSockets: () => typeof window.WebSocket === 'function',
};

/** Pair ordered labels with their local check, keeping first paint independent of browser details. */
function check<R extends (signal: AbortSignal) => string[] | Measurement | Promise<string[] | Measurement>>(
  fields: Reading[],
  run: R,
) {
  return { fields, labels: fields.map((field) => field.label), run };
}
/** Every test shares the same keyed descriptors from idle state through file export. */
const CHECKS = {
  webgl: check(core.WEBGL, graphics),
  canvas: check(core.CANVAS, canvasTest),
  audio: check(core.AUDIO, audioTest),
  display: check(core.DISPLAY, displayTest),
  media: check(core.MEDIA, mediaTest),
  fingerprint: check(core.FINGERPRINT, () => Object.values(SIGNALS).map(valueOf)),
  compatibility: check(core.COMPATIBILITY, () =>
    Object.values(FEATURES).map((read) => valueOf(() => (read() ? 'Available' : UNAVAILABLE))),
  ),
  fonts: check(FONTS, fontMetrics),
  graphics: check(LIMITS, graphicsLimits),
  codecs: survey(CODECS),
  locale: survey(LOCALE),
  input: survey(INPUT),
  preferences: survey(PREFERENCES),
  css: survey(SYNTAX),
  cookies: check(COOKIES, cookies),
  storage: check(STORAGE, storage),
  permissions: check(PERMISSIONS, permissions),
  privacy: check(PRIVACY, privacy),
  network: survey(NETWORK),
  timing: check(TIMING, timing),
  frames: check(FRAMES, framePacing),
  javascript: check(JAVASCRIPT, javascriptSpeed),
};
/** Values are bounded before reaching exports and the DOM. */
export { MAX_LENGTH, FRAME_COUNT, WORK } from './constants';
/** File import and table labels share this definition. */
export type { Reading };

/** Select from a fixed catalog of local checks, never from arbitrary URL input. */
export function checkFor<Id extends Tool['id']>(id: Id) {
  if (!Object.hasOwn(CHECKS, id)) throw new Error('Unknown browser test');
  return CHECKS[id];
}

/** The group that fails keeps its place in the report while the remaining checks complete. */
export async function measure(id: Tool['id'], signal: AbortSignal): Promise<Measurement> {
  const check = checkFor(id);
  try {
    const result = await check.run(signal);
    return Array.isArray(result) ? { values: result } : result;
  } catch (error) {
    return { values: check.labels.map(() => failure(error)) };
  }
}
