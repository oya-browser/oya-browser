/** The public test catalog must produce meaningful, bounded results without external access or persistent test data. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkFor, measure } from '@/app/tools/_checks';
import { TOOLS, type Tool } from '@/app/tools/catalog';
import { summarize, EMPTY } from '@/app/tools/report';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function rows(id: Tool['id'], signal = new AbortController().signal) {
  const values = (await measure(id, signal)).values;
  return Object.fromEntries(checkFor(id).labels.map((label, i) => [label, values[i]]));
}
function setupStore() {
  const data = new Map<string, string>([['untouched', 'private']]);
  const read = vi.fn((k: string) => data.get(k) ?? null);
  const remove = vi.fn((k: string) => data.delete(k));
  return { data, store: { getItem: read, setItem: (k: string, v: string) => data.set(k, v), removeItem: remove } };
}
describe('lab catalog and API boundaries', () => {
  it('has 22 unique tools, 178 distinct observations and a definition for every row', async () => {
    expect(TOOLS).toHaveLength(22);
    expect(new Set(TOOLS.map((t) => t.id)).size).toBe(22);
    expect(summarize(EMPTY, TOOLS).total).toBe(178);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    vi.stubGlobal('requestAnimationFrame', undefined);
    vi.stubGlobal('cookieStore', undefined);
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    for (const tool of TOOLS) {
      const { fields } = checkFor(tool.id);
      expect(new Set(fields.map((f) => f.id)).size).toBe(fields.length);
      expect(fields.every((f) => f.id && f.label && f.unit && f.note.length > 16)).toBe(true);
      const result = await measure(tool.id, new AbortController().signal);
      expect(result.values, tool.id).toHaveLength(fields.length);
      expect(
        result.values.every((v) => typeof v === 'string' && v.length > 0),
        tool.id,
      ).toBe(true);
    }
    expect(fetch).not.toHaveBeenCalled();
  });
  it('deletes each isolated storage marker while keeping unrelated keys untouched', async () => {
    const a = setupStore(),
      b = setupStore();
    vi.stubGlobal('localStorage', a.store);
    vi.stubGlobal('sessionStorage', b.store);
    vi.stubGlobal('navigator', { storage: { persisted: async () => false, estimate: vi.fn(), getDirectory: vi.fn() } });
    const v = await rows('storage');
    expect(v['Local storage']).toBe('Yes');
    expect(v['Session storage']).toBe('Yes');
    expect(v['Persistent mode']).toBe('No');
    for (const { store, data } of [a, b]) {
      expect([...data]).toEqual([['untouched', 'private']]);
      expect(store.getItem).not.toHaveBeenCalledWith('untouched');
      expect(store.removeItem).toHaveBeenCalledTimes(1);
    }
  });
  it('cleans up failed reads and retains the other storage results', async () => {
    const { store } = setupStore();
    store.getItem.mockReturnValueOnce(null).mockImplementation(() => {
      throw new DOMException('hidden', 'SecurityError');
    });
    vi.stubGlobal('localStorage', store);
    expect((await rows('storage'))['Local storage']).toBe('Blocked');
    expect(store.removeItem).toHaveBeenCalledOnce();
  });
  it('never enumerates cookies, uses a scoped random marker and verifies removal', async () => {
    const set = vi.fn(),
      get = vi.fn().mockResolvedValueOnce({ value: 'probe' }).mockResolvedValueOnce(null),
      remove = vi.fn(),
      all = vi.fn();
    vi.stubGlobal('cookieStore', { set, get, delete: remove, getAll: all });
    const v = await rows('cookies');
    expect(v['Cookie readback']).toBe('Yes');
    expect(v['Cookie removal']).toBe('Yes');
    const marker = set.mock.calls[0][0];
    expect(marker.path).toBe('/tools');
    expect(marker.expires).toBeGreaterThan(Date.now());
    expect(remove).toHaveBeenCalledWith({ name: marker.name, path: '/tools' });
    expect(get.mock.calls).toEqual([[marker.name], [marker.name]]);
    expect(all).not.toHaveBeenCalled();
  });
  it('removes a cookie marker after a stalled read is cancelled', async () => {
    const remove = vi.fn();
    const a = new AbortController();
    const get = vi
      .fn()
      .mockReturnValueOnce(new Promise(() => {}))
      .mockResolvedValue(null);
    vi.stubGlobal('cookieStore', { set: vi.fn(), get, delete: remove });
    const r = rows('cookies', a.signal);
    await vi.waitFor(() => expect(get).toHaveBeenCalledOnce());
    a.abort();
    await r;
    expect(remove).toHaveBeenCalledOnce();
  });
  it('reads permission states independently without asking for location or clipboard data', async () => {
    const read = vi.fn(),
      get = vi.fn();
    const query = vi.fn(async ({ name }) => {
      if (name === 'notifications') throw new DOMException('no', 'NotAllowedError');
      return { state: name === 'geolocation' ? 'granted' : 'prompt' };
    });
    vi.stubGlobal('navigator', {
      permissions: { query },
      clipboard: { readText: read },
      geolocation: { getCurrentPosition: get },
    });
    const v = await rows('permissions');
    expect(v.Location).toBe('Granted');
    expect(v.Notifications).toBe('Blocked');
    expect(v['Clipboard read']).toBe('Prompt');
    expect(get).not.toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
  });
  it('keeps explicitly disabled signals distinct from missing privacy preferences', async () => {
    vi.stubGlobal('navigator', { globalPrivacyControl: false, doNotTrack: null });
    const v = await rows('privacy');
    expect(v['Global Privacy Control']).toBe('false');
    expect(v['Do Not Track']).toBe('Not set');
  });
  it.each([
    ['1', '1'],
    ['0', '0'],
    [undefined, 'Unavailable'],
  ])('distinguishes a legacy DNT value of %s', async (raw, expected) => {
    vi.stubGlobal('navigator', { doNotTrack: raw });
    expect((await rows('privacy'))['Do Not Track']).toBe(expected);
  });
  it('keeps denied DNT access separate from an unset preference', async () => {
    vi.stubGlobal('navigator', {
      get doNotTrack() {
        throw new DOMException('', 'SecurityError');
      },
    });
    expect((await rows('privacy'))['Do Not Track']).toBe('Blocked');
  });
  it('explains missing TLS and uses only existing DNS timing and estimates', async () => {
    const nav = {
      domainLookupStart: 1,
      domainLookupEnd: 5,
      secureConnectionStart: 0,
      connectEnd: 6,
      connectStart: 6,
      nextHopProtocol: 'h2',
      loadEventEnd: 0,
      transferSize: 0,
    };
    const entries = vi.fn((name: string) => (name === 'navigation' ? [nav] : []));
    vi.stubGlobal('performance', { getEntriesByType: entries });
    vi.stubGlobal('navigator', { connection: { effectiveType: '4g', rtt: 0 } });
    const network = await rows('network');
    const timing = await rows('timing');
    expect(network.Interface).toBe('Unavailable');
    expect(network['Estimated round trip']).toBe('0 ms');
    expect(network['Document protocol']).toBe('h2');
    expect(timing['TLS handshake']).toBe('Unavailable');
    expect(timing['DNS lookup']).toBe('4 ms');
    expect(timing['Load complete']).toBe('Unavailable');
    expect(timing['Connection setup']).toBe('0 ms');
    nav.secureConnectionStart = 2;
    expect((await rows('timing'))['TLS handshake']).toBe('4 ms');
    expect(entries.mock.calls.every((c) => c[0] === 'navigation')).toBe(true);
  });
  it('reads font metrics independently when ink bounds are incomplete', async () => {
    const ctx = { measureText: vi.fn(() => ({ width: 65.555, actualBoundingBoxAscent: 16 })) };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
    const v = await rows('fonts');
    expect(v['Bold width']).toBe('65.56 CSS px');
    expect(v['Ink ascent']).toBe('16 CSS px');
    expect(v['Ink span']).toBe('Unavailable');
  });
  it('releases the graphics context even when a parameter is blocked', async () => {
    const loseContext = vi.fn();
    const gl = {
      isContextLost: () => false,
      getExtension: () => ({ loseContext }),
      getContextAttributes: () => ({ antialias: false }),
      getShaderPrecisionFormat: () => ({ precision: 23 }),
      getSupportedExtensions: () => ['a', 'b'],
      getParameter: () => {
        throw new DOMException('', 'SecurityError');
      },
    };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(gl as unknown as WebGLRenderingContext);
    const v = await rows('graphics');
    expect(v['Texture edge']).toBe('Blocked');
    expect(v.Extensions).toBe('2');
    expect(v['Fragment precision']).toBe('23');
    expect(loseContext).toHaveBeenCalledOnce();
  });
  it('tests parser and media capabilities without starting playback', async () => {
    vi.stubGlobal('CSS', { supports: (v: string) => v.includes('subgrid') });
    vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValueOnce('probably').mockReturnValue('');
    const playback = vi.spyOn(HTMLMediaElement.prototype, 'play');
    expect((await rows('css')).Subgrid).toBe('Yes');
    const codecs = await rows('codecs');
    expect(codecs['H.264']).toBe('probably');
    expect(codecs.HEVC).toBe('No support reported');
    expect(playback).not.toHaveBeenCalled();
  });
  it('distinguishes missing preferences from real control settings', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce)') || q.includes('fine)') }));
    expect((await rows('input'))['Any fine pointer']).toBe('Yes');
    const p = await rows('preferences');
    expect(p['Reduced motion']).toBe('reduce');
    expect(p.Contrast).toBe('Unavailable');
  });
});
