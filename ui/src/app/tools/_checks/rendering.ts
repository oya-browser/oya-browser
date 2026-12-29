/** Fixed specimens and lightweight GPU limit reads, without local font enumeration or large allocations. */
import { TYPE_SAMPLE, PIXEL_PLACES } from './constants';
import { valueOf, UNAVAILABLE, attempt } from './read';
import { reading } from './reading';
import { context, release } from './webgl';
/** Stable fonts keys keep report imports independent of table order. */
export const FONTS = [
  reading('serif-width', 'Serif width', 'CSS px', 'Advance width with the browser’s default serif face.'),
  reading('sans-width', 'Sans width', 'CSS px', 'Advance width with the browser’s default sans-serif face.'),
  reading('monospace-width', 'Monospace width', 'CSS px', 'Advance width using the default fixed-width font.'),
  reading('system-width', 'System width', 'CSS px', 'Advance width using the operating system UI font.'),
  reading('bold-width', 'Bold width', 'CSS px', 'Advance width of the same sans-serif sample in bold weight.'),
  reading(
    'italic-width',
    'Italic width',
    'CSS px',
    'Advance width in italic sans-serif. A synthesized slant may preserve width.',
  ),
  reading('ink-ascent', 'Ink ascent', 'CSS px', 'Height of visible sans-serif ink above the alphabetic baseline.'),
  reading('ink-descent', 'Ink descent', 'CSS px', 'Depth of visible sans-serif ink below the baseline.'),
  reading('ink-span', 'Ink span', 'CSS px', 'Total width of visible sans-serif ink, excluding empty side space.'),
];

/** Skip missing text metrics rather than formatting NaN. */
function pixels(value: number) {
  return Number.isFinite(value) ? Number(value.toFixed(PIXEL_PLACES)) + ' CSS px' : UNAVAILABLE;
}
/** Keep layout independent of site fonts and user content. */
function text(ctx: CanvasRenderingContext2D, family = 'sans-serif', style = 'normal') {
  ctx.font = style + ' ' + TYPE_SAMPLE.size + 'px ' + family;
  return ctx.measureText(TYPE_SAMPLE.text);
}
/** Take the same sample for each family and keep missing bounds separate. */
export function fontMetrics() {
  const c = document.createElement('canvas').getContext('2d');
  if (!c) return FONTS.map(() => UNAVAILABLE);
  const widths = ['serif', 'sans-serif', 'monospace', 'system-ui'].map((f) => valueOf(() => pixels(text(c, f).width)));
  const weight = ['bold', 'italic'].map((s) => valueOf(() => pixels(text(c, undefined, s).width)));
  return [...widths, ...weight, ...ink(c)];
}
/** Ink bounds need not match the advance width of the text. */
function ink(c: CanvasRenderingContext2D) {
  const m = attempt(() => text(c));
  if (typeof m === 'string') return [m, m, m];
  const span = () => m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
  return [() => m.actualBoundingBoxAscent, () => m.actualBoundingBoxDescent, span].map((read) =>
    valueOf(() => pixels(read())),
  );
}
/** Stable graphics keys keep report imports independent of table order. */
export const GRAPHICS = [
  reading('texture-edge', 'Texture edge', 'px', 'Maximum width or height of one two-dimensional texture.'),
  reading('cube-map-edge', 'Cube map edge', 'px', 'Maximum edge length supported by a cube map face.'),
  reading('renderbuffer-edge', 'Renderbuffer edge', 'px', 'Largest permitted dimension of an offscreen render target.'),
  reading(
    'vertex-attributes',
    'Vertex attributes',
    'slots',
    'Number of independent vertex attribute slots available to a shader.',
  ),
  reading('texture-units', 'Texture units', 'units', 'Combined texture units addressable across all shader stages.'),
  reading(
    'vertex-uniforms',
    'Vertex uniforms',
    'vectors',
    'Four-component uniform vectors available in a vertex shader.',
  ),
  reading(
    'fragment-uniforms',
    'Fragment uniforms',
    'vectors',
    'Four-component uniform vectors available in a fragment shader.',
  ),
  reading(
    'varying-vectors',
    'Varying vectors',
    'vectors',
    'Interpolated four-component vectors between shader stages.',
  ),
  reading('depth-buffer', 'Depth buffer', 'bits', 'Precision of the depth buffer for this default context.'),
  reading(
    'stencil-buffer',
    'Stencil buffer',
    'bits',
    'Precision of this stencil buffer. Zero can indicate that it was not requested.',
  ),
  reading(
    'fragment-precision',
    'Fragment precision',
    'bits',
    'Significant bits in high-precision floating point fragment calculations.',
  ),
  reading(
    'extensions',
    'Extensions',
    'count',
    'Number of advertised WebGL extensions, without enabling every extension.',
  ),
  reading('antialiasing', 'Antialiasing', 'state', 'Whether the context was created with smoothing enabled.'),
  reading(
    'shading-language',
    'Shading language',
    'version',
    'Shader language version exposed by the selected graphics context.',
  ),
];

/** Parameter names are fixed by WebGL. */
const LIMITS = [
  'MAX_TEXTURE_SIZE',
  'MAX_CUBE_MAP_TEXTURE_SIZE',
  'MAX_RENDERBUFFER_SIZE',
  'MAX_VERTEX_ATTRIBS',
  'MAX_COMBINED_TEXTURE_IMAGE_UNITS',
  'MAX_VERTEX_UNIFORM_VECTORS',
  'MAX_FRAGMENT_UNIFORM_VECTORS',
  'MAX_VARYING_VECTORS',
  'DEPTH_BITS',
  'STENCIL_BITS',
] as const;
/** Each read can independently fail on a restricted context. */
function limits(gl: WebGLRenderingContext) {
  const parameters = LIMITS.map((key) => valueOf(() => gl.getParameter(gl[key])));
  const bits = valueOf(() => gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT)?.precision);
  const extensions = valueOf(() => gl.getSupportedExtensions()?.length);
  const aa = valueOf(() => gl.getContextAttributes()?.antialias);
  return [...parameters, bits, extensions, aa, valueOf(() => gl.getParameter(gl.SHADING_LANGUAGE_VERSION))];
}
/** Release the independent limits context before any frame measurements start. */
export function graphicsLimits() {
  const v2 = context('webgl2');
  const gl = typeof v2 === 'string' ? context('webgl') : v2;
  if (typeof gl === 'string') return GRAPHICS.map(() => gl);
  try {
    return gl.isContextLost() ? GRAPHICS.map(() => UNAVAILABLE) : limits(gl);
  } finally {
    release(gl);
  }
}
