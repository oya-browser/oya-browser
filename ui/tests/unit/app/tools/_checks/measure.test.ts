/** Exercise the actual in-tab checks with deterministic, local replacements for browser APIs. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { measure, checkFor } from '@/app/tools/_checks';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Keep label and value assertions together, without depending on any particular group order. */
async function report(id: Parameters<typeof measure>[0]) {
  const { values, preview } = await measure(id, new AbortController().signal);
  const labels = checkFor(id).labels;
  expect(values.length).toBe(labels.length);
  return { preview, rows: Object.fromEntries(labels.map((key, i) => [key, values[i]])) };
}

/** Create independent two-pixel readbacks and keep all rendering native calls off the network. */
function drawing(color: number) {
  const data = new Uint8ClampedArray([color, color, color, 255, 0, 0, 0, 255]);
  return {
    fillRect: vi.fn(),
    beginPath: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    fillText: vi.fn(),
    getImageData: vi.fn(() => ({ data })),
    measureText: () => ({ width: 12.25 }),
  } as unknown as CanvasRenderingContext2D;
}

describe('local profile measurements', () => {
  it.each([
    [11, '0'],
    [85, '1'],
  ])('compares two drawings and counts a changed pixel once for %d', async (channel, expected) => {
    const one = drawing(11);
    const two = drawing(channel);
    const request = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValueOnce(one)
      .mockReturnValueOnce(two);
    const { rows, preview } = await report('canvas');
    expect(request.mock.contexts[0]).not.toBe(request.mock.contexts[1]);
    expect(rows['Text width']).toBe('12.25 px');
    expect(rows['Different pixels']).toBe(expected);
    expect(preview?.kind).toBe('canvas');
    expect(one.fillText).toHaveBeenCalledOnce();
    expect(two.fillText).toHaveBeenCalledOnce();
  });

  it('explains blocked readback while keeping independently measured text', async () => {
    const ctx = drawing(5);
    vi.mocked(ctx.getImageData).mockImplementation(() => {
      throw new DOMException('private', 'SecurityError');
    });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx);
    const { rows, preview } = await report('canvas');
    expect(rows['Pixel readback']).toBe('Blocked');
    expect(rows['Text width']).toBe('12.25 px');
    expect(preview).toBeUndefined();
  });

  it('derives the levels from the offline signal and plots only a reduced sample', async () => {
    const live = vi.fn();
    vi.stubGlobal('AudioContext', live);
    const start = vi.fn();
    vi.stubGlobal(
      'OfflineAudioContext',
      class {
        createOscillator() {
          return { frequency: {}, connect() {}, start, stop() {} };
        }
        createGain() {
          return { gain: { setValueAtTime() {}, linearRampToValueAtTime() {} }, connect() {} };
        }
        async startRendering() {
          return { sampleRate: 48000, getChannelData: () => new Float32Array(1152).fill(-0.5) };
        }
      },
    );
    const { rows, preview } = await report('audio');
    expect(rows).toMatchObject({ 'Offline rendering': 'Rendered', 'Peak level': '0.5000', 'RMS level': '0.5000' });
    expect(preview?.kind === 'audio' && preview.samples).toEqual(Array(192).fill(-0.5));
    expect(start).toHaveBeenCalledOnce();
    expect(live).not.toHaveBeenCalled();
  });

  it('reports lack of offline audio support gracefully', async () => {
    vi.stubGlobal('OfflineAudioContext', undefined);
    const { rows, preview } = await report('audio');
    expect(rows['Offline rendering']).toBe('Unavailable');
    expect(preview).toBeUndefined();
  });

  it('releases the layout specimen when client rectangles are blocked', async () => {
    const count = document.body.childElementCount;
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockImplementation(() => {
      throw new DOMException('hidden', 'SecurityError');
    });
    vi.stubGlobal('screen', { width: 1200, height: 900, colorDepth: 24 });
    vi.stubGlobal('innerWidth', 800);
    vi.stubGlobal('innerHeight', 600);
    const { rows, preview } = await report('display');
    expect(rows['Text rectangle']).toBe('Blocked');
    expect(rows.Screen).toBe('1200 × 900 CSS px');
    expect(preview).toEqual({
      kind: 'display',
      screen: { width: 1200, height: 900 },
      viewport: { width: 800, height: 600 },
    });
    expect(document.body.childElementCount).toBe(count);
  });

  it('reads permissions without acquiring devices, creating peer connections or opening the network', async () => {
    const access = vi.fn();
    const query = vi.fn(async ({ name }) => ({ state: name === 'camera' ? 'denied' : 'prompt' }));
    vi.stubGlobal('navigator', {
      permissions: { query },
      mediaDevices: { getUserMedia: access, getDisplayMedia: access, enumerateDevices: access },
    });
    vi.stubGlobal('RTCPeerConnection', access);
    vi.stubGlobal('fetch', access);
    const { rows } = await report('media');
    expect(rows).toMatchObject({
      'Peer connections': 'Available',
      'Media capture': 'Available',
      'Camera permission': 'Denied',
      'Microphone permission': 'Prompt',
    });
    expect(query).toHaveBeenCalledTimes(2);
    expect(access).not.toHaveBeenCalled();
  });

  it('keeps a prompt state when a second permission stalls and ignores late resolution', async () => {
    vi.useFakeTimers();
    const pending = Promise.withResolvers<{ state: string }>();
    const query = vi.fn().mockResolvedValueOnce({ state: 'prompt' }).mockReturnValueOnce(pending.promise);
    vi.stubGlobal('navigator', { permissions: { query } });
    const result = report('media');
    await vi.advanceTimersByTimeAsync(3000);
    const { rows } = await result;
    pending.resolve({ state: 'granted' });
    expect(rows['Microphone permission']).toBe('Timed out');
    expect(rows['Camera permission']).toBe('Prompt');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('bounds language and brand lists and preserves false and zero', async () => {
    vi.stubGlobal('navigator', {
      languages: Array(20).fill('en'),
      userAgentData: { mobile: false, brands: Array(20).fill({ brand: 'Test', version: '5' }), platform: 'Test OS' },
      maxTouchPoints: 0,
      plugins: [],
    });
    const { rows } = await report('fingerprint');
    expect(rows['Browser brands'].split(', ')).toHaveLength(8);
    expect(rows['Language preferences'].split(', ')).toHaveLength(8);
    expect(rows['Mobile hint']).toBe('false');
    expect(rows['Max touch points']).toBe('0');
    expect(rows['Plugin count']).toBe('0');
  });
});
