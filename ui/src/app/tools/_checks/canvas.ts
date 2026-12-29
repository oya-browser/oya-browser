/** Draw two independent 2D specimens and compare them locally, without deriving an identifier. */
import { CHANNELS, PIXEL_PLACES, SPECIMEN as ART, TILE } from './constants';
import { attempt, UNAVAILABLE } from './read';
import type { Measurement } from './measurement';

/** Each row has an explanation on the Canvas page. */
export const PAINT = ['Drawing size', 'Text width', 'Pixel readback', 'Different pixels'] as const;

/** A fixed target prevents a high-DPI display from changing the workload or allocation. */
function surface() {
  const canvas = document.createElement('canvas');
  canvas.width = TILE.width;
  canvas.height = TILE.height;
  return canvas.getContext('2d', { willReadFrequently: true });
}

/** Draw circular edges, a cutout and text to exercise anti-aliasing and text rasterization. */
function circle(ctx: CanvasRenderingContext2D, offset: number, radius: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(ART.x + offset, ART.y + offset, radius, 0, Math.PI + Math.PI);
  ctx.fill();
}

/** Use Oya's public design tokens and the same generic font for each pass. */
function draw(ctx: CanvasRenderingContext2D, style: CSSStyleDeclaration) {
  const ink = style.getPropertyValue('--night');
  ctx.fillStyle = ink;
  ctx.fillRect(0, 0, TILE.width, TILE.height);
  circle(ctx, 0, ART.outer, style.getPropertyValue('--lime'));
  circle(ctx, ART.offset, ART.inner, ink);
  ctx.fillStyle = style.getPropertyValue('--ivory');
  ctx.font = `600 ${ART.font}px sans-serif`;
  ctx.fillText('Oya Aa', ART.textX, ART.baseline);
}

/** Handle denied or missing readback without discarding the measured text width. */
function specimen() {
  const ctx = surface();
  if (!ctx) return null;
  draw(ctx, getComputedStyle(document.documentElement));
  const width = attempt(() => ctx.measureText('Oya Aa').width.toFixed(PIXEL_PLACES) + ' px');
  const image = attempt(() => ctx.getImageData(0, 0, TILE.width, TILE.height));
  return { width, image };
}

/** Compare all four channels at once, counting each changed pixel once. */
function differences(first: ImageData, second: ImageData) {
  const a = new Uint32Array(first.data.buffer, first.data.byteOffset, first.data.byteLength / CHANNELS);
  const b = new Uint32Array(second.data.buffer, second.data.byteOffset, second.data.byteLength / CHANNELS);
  let changed = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) changed++;
  return changed;
}

/** Retain the first image for display only. No pixel data is included in copied text. */
export function canvasTest(): Measurement {
  const first = attempt(specimen);
  if (typeof first === 'string') return { values: PAINT.map(() => first) };
  const prefix = [`${TILE.width} × ${TILE.height} px`, first.width];
  if (typeof first.image === 'string') return { values: [...prefix, first.image, UNAVAILABLE] };
  const second = attempt(() => specimen()?.image);
  if (typeof second === 'string') return { values: [...prefix, second, UNAVAILABLE] };
  return compare(prefix, first.image, second);
}

/** Retain no second buffer once the channel comparison is complete. */
function compare(prefix: string[], image: ImageData, second: ImageData): Measurement {
  const count = differences(image, second);
  return {
    values: [...prefix, count ? 'Drawings differ' : 'Identical drawings', String(count)],
    preview: { kind: 'canvas', image },
  };
}
