/** Measure the CSS coordinate spaces used for layout without retaining a DOM specimen. */
import { PIXEL_PLACES } from './constants';
import { attempt, valueOf, UNAVAILABLE } from './read';
import type { Dimensions, Measurement } from './measurement';

/** Labels shared with the idle and completed screen test. */
export const LAYOUT = ['Screen', 'Viewport', 'Visual viewport', 'Pixel ratio', 'Color depth', 'Text rectangle'];

/** Ignore invalid dimensions instead of painting an invented rectangle. */
function size(width?: number, height?: number) {
  if (!width || !height || !Number.isFinite(width + height) || width < 0 || height < 0) return null;
  return { width, height };
}

/** Keep precision for fractional sizes while omitting redundant trailing zeroes. */
const px = (value: number) => Number(value.toFixed(PIXEL_PLACES));

/** Label every size in CSS pixels so it can be interpreted without the illustration. */
function describe(dimensions: Dimensions | string) {
  if (typeof dimensions === 'string') return dimensions;
  return `${px(dimensions.width)} × ${px(dimensions.height)} CSS px`;
}

/** Keep the specimen out of normal page flow and out of the accessibility tree. */
function specimen() {
  const node = document.createElement('span');
  node.style.cssText =
    'position:fixed;top:0;left:0;visibility:hidden;white-space:nowrap;font-size:16px;line-height:1.5';
  node.textContent = 'Oya Browser';
  return node;
}

/** The measured node is removed even when privacy restrictions block layout reads. */
function rectangle() {
  const node = specimen();
  try {
    document.body.append(node);
    const rect = node.getClientRects()[0];
    return size(rect?.width, rect?.height);
  } finally {
    node.remove();
  }
}

/** Read visual and physical settings independently from the page layout. */
function details() {
  const visual = attempt(() => size(window.visualViewport?.width, window.visualViewport?.height));
  const ratio = valueOf(() => window.devicePixelRatio || UNAVAILABLE);
  const depth = valueOf(() => (screen.colorDepth ? screen.colorDepth + ' bits' : UNAVAILABLE));
  return [describe(visual), ratio, depth, describe(attempt(rectangle))];
}

/** The diagram uses only the dimensions captured at run time, not the current window on a later render. */
export function displayTest(): Measurement {
  const screen = attempt(() => size(window.screen.width, window.screen.height));
  const viewport = attempt(() => size(innerWidth, innerHeight));
  const values = [describe(screen), describe(viewport), ...details()];
  if (typeof screen === 'string' || typeof viewport === 'string') return { values };
  return { values, preview: { kind: 'display', screen, viewport } };
}
