/** Exercise the graphics lifecycle with distinct contexts, synthetic frames and a simulated pixel buffer. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { checkFor } from '@/app/tools/_checks';

function context(name: string) {
  const loseContext = vi.fn();
  const color = new Uint8Array(4);
  return {
    VENDOR: 'standard vendor',
    RENDERER: 'standard renderer',
    getExtension: vi.fn((key: string) => {
      if (key === 'WEBGL_lose_context') return { loseContext };
      if (key === 'WEBGL_debug_renderer_info')
        return { UNMASKED_VENDOR_WEBGL: 'driver', UNMASKED_RENDERER_WEBGL: name };
      return null;
    }),
    loseContext,
    isContextLost: vi.fn(() => false),
    getParameter: vi.fn((key: string) => key),
    clear: vi.fn(),
    clearColor: vi.fn((red: number, green: number) => color.set([red * 255, green * 255, 0, 255])),
    readPixels: vi.fn((_x, _y, _w, _h, _format, _type, out: Uint8Array) => out.set(color)),
  };
}

/** Issue exactly the frames the test supplies, so a stalled tab needs no wall-clock time. */
function frames() {
  let callback: FrameRequestCallback;
  vi.stubGlobal(
    'requestAnimationFrame',
    vi.fn((fn: FrameRequestCallback) => {
      callback = fn;
      return 5;
    }),
  );
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  return (...times: number[]) => times.forEach((time) => callback(time));
}

function setup() {
  const one = context('Legacy');
  const two = context('Modern');
  const request = vi
    .spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockImplementation((version) => (version === 'webgl' ? one : two) as unknown as WebGLRenderingContext);
  const controller = new AbortController();
  const run = () => checkFor('webgl').run(controller.signal);
  return { one, two, request, run, controller, tick: frames() };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('WebGL test', () => {
  it('uses a separate canvas per version and measures completed intervals on WebGL 2', async () => {
    const { request, run, tick, one, two } = setup();
    const result = run();
    expect(request.mock.contexts[0]).not.toBe(request.mock.contexts[1]);
    expect(request.mock.calls.map(([name]) => name)).toEqual(['webgl', 'webgl2']);
    tick(0, 250, 500, 750, 1000);
    expect(await result).toEqual(['Available', 'Available', 'driver', 'Modern', '4 fps']);
    expect(two.readPixels).toHaveBeenCalledTimes(5);
    expect(one.clear).not.toHaveBeenCalled();
    expect(one.loseContext).toHaveBeenCalledOnce();
    expect(two.loseContext).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('falls back to WebGL 1 and standard GPU strings when the extension and WebGL 2 are unavailable', async () => {
    const { run, request, tick, one } = setup();
    request.mockReturnValueOnce(one as unknown as WebGLRenderingContext).mockReturnValueOnce(null);
    one.getExtension.mockReturnValue(null);
    const result = run();
    tick(0, 500, 1000);
    expect(await result).toEqual(['Available', 'Unavailable', 'standard vendor', 'standard renderer', '2 fps']);
  });

  it('preserves denial and absence separately without scheduling a frame', async () => {
    const { run, request } = setup();
    request
      .mockImplementationOnce(() => {
        throw new DOMException('hidden', 'SecurityError');
      })
      .mockReturnValueOnce(null);
    expect(await run()).toEqual(['Blocked', 'Unavailable', 'Unavailable', 'Unavailable', 'Unavailable']);
    expect(requestAnimationFrame).not.toHaveBeenCalled();
  });

  it('refuses to report a frame rate for a stale pixel, without losing the other results', async () => {
    const { run, tick, two } = setup();
    two.readPixels.mockImplementation(() => {});
    const result = run();
    tick(0);
    expect(await result).toEqual(['Available', 'Available', 'driver', 'Modern', 'Could not verify rendering']);
    expect(two.loseContext).toHaveBeenCalledOnce();
  });

  it('handles a context lost mid-sample', async () => {
    const { run, tick, two } = setup();
    const result = run();
    tick(0);
    two.isContextLost.mockReturnValue(true);
    tick(200);
    expect((await result).at(-1)).toBe('Could not verify rendering');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('keeps renderer details if reading pixels throws', async () => {
    const { run, tick, two } = setup();
    two.readPixels.mockImplementation(() => {
      throw new Error('no pixel access');
    });
    const result = run();
    tick(10);
    expect((await result).slice(-2)).toEqual(['Modern', 'Unavailable']);
    expect(two.loseContext).toHaveBeenCalledOnce();
  });

  it('bounds a stalled animation callback and cancels the last request', async () => {
    const { run, one, two } = setup();
    const result = run();
    vi.advanceTimersByTime(3000);
    expect((await result).at(-1)).toBe('Timed out');
    expect(cancelAnimationFrame).toHaveBeenCalledWith(5);
    for (const gl of [one, two]) expect(gl.loseContext).toHaveBeenCalledOnce();
  });

  it('cleans up the timer and the canvases when leaving during a run', async () => {
    const { run, controller, one, two } = setup();
    const result = run();
    controller.abort();
    expect((await result).at(-1)).toBe('Unavailable');
    expect(vi.getTimerCount()).toBe(0);
    expect(cancelAnimationFrame).toHaveBeenCalledOnce();
    for (const gl of [one, two]) expect(gl.loseContext).toHaveBeenCalledOnce();
  });
});
