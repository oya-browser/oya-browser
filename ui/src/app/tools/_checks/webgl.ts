/** Separate WebGL versions need separate canvases since each canvas binds its first context type. */
import { SIZE } from './constants';
import { attempt, BLOCKED, UNAVAILABLE, valueOf } from './read';
import { sample } from './sample';

/** The initial report and completed report share the same order. */
export const GRAPHICS = ['WebGL 1', 'WebGL 2', 'GPU vendor', 'Renderer', 'Rendering sample'] as const;

/** Request a small drawing buffer only when a visitor starts the test. */
export function context(version: 'webgl' | 'webgl2') {
  return attempt(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    return canvas.getContext(version) as WebGLRenderingContext | WebGL2RenderingContext | null;
  });
}

/** A missing context may reflect a privacy setting rather than missing hardware. */
type Context = ReturnType<typeof context>;

/** Stop holding GPU resources even if a browser denied a diagnostic read. */
export function release(gl: Context) {
  if (typeof gl !== 'string') attempt(() => gl.getExtension('WEBGL_lose_context')?.loseContext());
}

/** Fall back to the standard, often masked values when driver details are restricted. */
function parameter(gl: WebGLRenderingContext, field: 'VENDOR' | 'RENDERER') {
  const debug = attempt(() => gl.getExtension('WEBGL_debug_renderer_info'));
  if (typeof debug !== 'string') {
    const token = field === 'VENDOR' ? debug.UNMASKED_VENDOR_WEBGL : debug.UNMASKED_RENDERER_WEBGL;
    const value = attempt(() => gl.getParameter(token));
    if (value && value !== UNAVAILABLE && value !== BLOCKED) return value;
  }
  return gl.getParameter(gl[field]);
}

/** A lost context is unusable even if creation returned an object. */
function status(gl: Context) {
  if (typeof gl === 'string') return gl;
  return attempt(() => (gl.isContextLost() ? UNAVAILABLE : 'Available'));
}

/** Keep a blocked read local to its own row. */
async function report(first: Context, second: Context, signal: AbortSignal) {
  const one = status(first);
  const two = status(second);
  const gl = two === 'Available' ? second : one === 'Available' ? first : undefined;
  if (!gl || typeof gl === 'string') return [one, two, UNAVAILABLE, UNAVAILABLE, UNAVAILABLE];
  const vendor = valueOf(() => parameter(gl, 'VENDOR'));
  const renderer = valueOf(() => parameter(gl, 'RENDERER'));
  const result = await sample(gl, signal);
  return [one, two, vendor, renderer, result];
}

/** Always relinquish both buffers, including when a sample fails or its page goes away. */
export async function graphics(signal: AbortSignal) {
  const first = context('webgl');
  const second = context('webgl2');
  try {
    return await report(first, second, signal);
  } finally {
    release(first);
    release(second);
  }
}
