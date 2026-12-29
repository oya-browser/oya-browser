/** Measure verified WebGL canvas clears at the browser’s animation cadence with a finite lifetime. */
import { CHANNELS, DEADLINE_MS, FULL, SAMPLE_MS } from './constants';
import { attempt, UNAVAILABLE } from './read';

/** Alternating colors make a stale or blank result fail even when frame callbacks continue. */
function draw(gl: WebGLRenderingContext, pixel: Uint8Array, red: boolean) {
  gl.clearColor(Number(red), Number(!red), 0, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
  pixel.fill(0);
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
  return pixel[0] === (red ? FULL : 0) && pixel[1] === (red ? 0 : FULL) && pixel[3] === FULL && !gl.isContextLost();
}

/** The first read establishes a baseline, so only subsequent intervals contribute to the rate. */
function rate(elapsed: number, intervals: number) {
  if (elapsed >= DEADLINE_MS) return 'Timed out';
  if (elapsed < SAMPLE_MS) return '';
  return Math.round((intervals * SAMPLE_MS) / elapsed) + ' fps';
}

/** Track one run independently, including the small readback buffer. */
function meter(gl: WebGLRenderingContext) {
  const pixel = new Uint8Array(CHANNELS);
  let start: number | undefined;
  let intervals = 0;
  return (now: number) => {
    start ??= now;
    if (!draw(gl, pixel, (intervals & 1) === 0)) return 'Could not verify rendering';
    return rate(now - start, intervals++);
  };
}

/** Keep frame scheduling errors local to the sample. */
function enqueue(next: FrameRequestCallback, finish: (text: string) => void) {
  const id = attempt(() => requestAnimationFrame(next));
  if (typeof id === 'string') return finish(id);
  return id;
}

/** Keep the frame request cancellable even when a graphics API throws during a callback. */
function frames(gl: WebGLRenderingContext, finish: (text: string) => void) {
  const measure = meter(gl);
  let frame: number | void;
  const request = (now?: number) => {
    const result = now === undefined ? '' : attempt(() => measure(now));
    if (result) return finish(result);
    frame = enqueue(request, finish);
  };
  return { request, cancel: () => typeof frame === 'number' && cancelAnimationFrame(frame) };
}

/** Stop waiting when a hidden tab stops painting or a visitor navigates away. */
function deadline(signal: AbortSignal, done: (text: string) => void) {
  const timer = setTimeout(() => done('Timed out'), DEADLINE_MS);
  const stop = () => done(UNAVAILABLE);
  signal.addEventListener('abort', stop, { once: true });
  return () => {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
  };
}

/** Keep the cleanup together across success, interruption and timeouts. */
function schedule(gl: WebGLRenderingContext, signal: AbortSignal, done: (text: string) => void) {
  const loop = frames(gl, finish);
  const clear = deadline(signal, finish);
  /** A deadline or a frame can finish this sample. */
  function finish(text: string) {
    clear();
    attempt(loop.cancel);
    done(text);
  }
  loop.request();
}

/** Never start an uncancellable sample. */
export function sample(gl: WebGLRenderingContext, signal: AbortSignal): Promise<string> {
  if (signal.aborted || typeof cancelAnimationFrame !== 'function') return Promise.resolve(UNAVAILABLE);
  return new Promise((resolve) => schedule(gl, signal, resolve));
}
