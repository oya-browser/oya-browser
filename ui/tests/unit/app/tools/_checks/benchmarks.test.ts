/** A controllable clock exercises both sampling loops without actual frame or timeout waits. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { measure } from '@/app/tools/_checks';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function frames() {
  let tick: FrameRequestCallback = () => {};
  const schedule = vi.fn((f: FrameRequestCallback) => {
    tick = f;
    return 9;
  });
  const cancel = vi.fn();
  vi.stubGlobal('requestAnimationFrame', schedule);
  vi.stubGlobal('cancelAnimationFrame', cancel);
  return { tick: (n: number) => tick(n), schedule, cancel };
}
describe('timing samples', () => {
  it('calculates chart values from the actual animation timestamps', async () => {
    const f = frames();
    const result = measure('frames', new AbortController().signal);
    for (let i = 0; i <= 30; i++) f.tick(i * 16 + (i === 30 ? 32 : 0));
    const data = await result;
    expect(data.trace).toHaveLength(30);
    expect(data.values).toEqual(['30', '512 ms', '16 ms', '16 ms', '16 ms', '48 ms', '1']);
    expect(vi.getTimerCount()).toBe(0);
  });
  it('cancels the queued frame on a deadline', async () => {
    const f = frames();
    const result = measure('frames', new AbortController().signal);
    await vi.advanceTimersByTimeAsync(2600);
    expect((await result).values.every((v) => v === 'Timed out')).toBe(true);
    expect(f.cancel).toHaveBeenCalledWith(9);
  });
  it('abandons a cancelled workload and disarms scheduled tasks', async () => {
    const owner = new AbortController();
    const result = measure('javascript', owner.signal);
    owner.abort();
    expect((await result).trace).toBeUndefined();
    expect(vi.getTimerCount()).toBe(0);
  });
  it('finishes if scheduling fails during a sample', async () => {
    const f = frames();
    const result = measure('frames', new AbortController().signal);
    f.schedule.mockImplementationOnce(() => {
      throw new Error('scheduling blocked');
    });
    f.tick(20);
    expect((await result).values[0]).toBe('Unavailable');
  });
  it('preserves real zeros with a coarse clock and checks deterministic output', async () => {
    vi.spyOn(performance, 'now').mockReturnValue(3);
    const result = measure('javascript', new AbortController().signal);
    await vi.runAllTimersAsync();
    const data = await result;
    expect(data.trace).toEqual(Array(12).fill(0));
    expect(data.values.at(-1)).toBe('Yes');
  });
});
