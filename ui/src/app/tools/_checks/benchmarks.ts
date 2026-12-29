/** Take real timed samples, yielding between batches and stopping when the run is discarded. */
import { bounded } from './bounded';
import { FRAME_COUNT, MIDPOINT, MS_PLACES, PERCENTILE, SLOW_MS, WORK } from './constants';
import { reading, units, yesNo } from './reading';
import { UNAVAILABLE, attempt } from './read';
import type { Measurement } from './measurement';
/** Stable frames keys keep report imports independent of table order. */
export const FRAMES = [
  reading('intervals', 'Intervals', 'count', 'Consecutive animation intervals collected in this visible tab.'),
  reading('elapsed', 'Elapsed', 'ms', 'Total time covered by the sampled intervals.'),
  reading('shortest-frame', 'Shortest frame', 'ms', 'Smallest delay between consecutive animation callbacks.'),
  reading('median-frame', 'Median frame', 'ms', 'The typical delay, halfway through the sorted interval values.'),
  reading(
    '95th-percentile',
    '95th percentile',
    'ms',
    'At least 95 percent of observed intervals were at or below this delay.',
  ),
  reading('longest-frame', 'Longest frame', 'ms', 'Longest delay in this sample. Background work can produce a spike.'),
  reading('slow-intervals', 'Slow intervals', 'count', 'Number of intervals longer than 33.33 ms in this short run.'),
];

/** Stable javascript keys keep report imports independent of table order. */
export const JAVASCRIPT = [
  reading('batches', 'Batches', 'count', 'Number of numeric passes that finished. Each uses the same workload.'),
  reading('compute-time', 'Compute time', 'ms', 'Sum of measured batch times. Scheduling breaks are excluded.'),
  reading(
    'fastest-batch',
    'Fastest batch',
    'ms',
    'Lowest elapsed time observed for a single batch, subject to timer precision.',
  ),
  reading(
    'median-batch',
    'Median batch',
    'ms',
    'Typical compute time, calculated from the middle two passes in sorted order.',
  ),
  reading('95th-percentile', '95th percentile', 'ms', 'Upper-tail batch duration, rounded to the next observed rank.'),
  reading(
    'slowest-batch',
    'Slowest batch',
    'ms',
    'Longest elapsed time for one batch, including any pauses during the work.',
  ),
  reading(
    'consistent-output',
    'Consistent output',
    'state',
    'Whether all batches produced the same final value. A timing difference alone is normal.',
  ),
];

/** Format only the final calculated statistic, retaining sample precision for comparison. */
const ms = (n: number) => units(Number(n.toFixed(MS_PLACES)), 'ms');
/** Median for both odd and even sample counts. */
function median(sorted: number[]) {
  const middle = (sorted.length - 1) * MIDPOINT;
  return (sorted[Math.floor(middle)] + sorted[Math.ceil(middle)]) * MIDPOINT;
}
/** Both reports use the identical sample source for the plot and the figures. */
function summary(samples: number[], last: string): Measurement {
  const sorted = [...samples].sort((a, b) => a - b);
  const total = samples.reduce((a, b) => a + b, 0);
  const tail = sorted[Math.ceil(PERCENTILE * samples.length) - 1];
  const stats = [total, sorted[0], median(sorted), tail, sorted[sorted.length - 1]];
  const values = [String(samples.length), ...stats.map(ms), last];
  return { values, trace: samples };
}
/** Allocate a fixed buffer once per batch. The final element keeps the result observable. */
function workload() {
  const values = new Uint32Array(WORK.size);
  let seed = 1;
  for (let pass = 0; pass < WORK.passes; pass++) {
    for (let i = 0; i < values.length; i++) {
      seed = values[i] = Math.imul(seed, WORK.step) + WORK.offset;
    }
  }
  return values[values.length - 1];
}
/** Use a timer for CPU batches and native animation callbacks for pacing. */
function queue(frames: boolean, step: (time: number) => void) {
  if (frames) {
    const id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }
  const id = setTimeout(() => step(0), 0);
  return () => clearTimeout(id);
}
/** Keep the batch result in the timed loop, but exclude the delay between tasks. */
function batch(output: number[]) {
  const start = performance.now();
  output.push(workload());
  return performance.now() - start;
}
/** Each sampler retains only bounded arrays until completion. */
function sampler(frames: boolean, samples: number[] = [], output: number[] = []) {
  let last: number | undefined;
  return (now: number) => {
    if (!frames) samples.push(batch(output));
    else if (last !== undefined) samples.push(now - last);
    last = now;
    return finish(frames, samples, output);
  };
}
/** Reject invalid clocks and retain a valid zero on coarse timers. */
function finish(frames: boolean, samples: number[], output: number[]) {
  if (samples.length < (frames ? FRAME_COUNT : WORK.batches)) return false;
  if (samples.some((v) => !Number.isFinite(v) || v < 0)) return UNAVAILABLE;
  const slow = String(samples.filter((v) => v > SLOW_MS).length);
  return summary(samples, frames ? slow : yesNo(output.every((v) => v === output[0])));
}
/** A delayed callback can fail after the first frame. Always publish a terminal state. */
function clock(frames: boolean, complete: (r: Measurement | string) => void) {
  const sample = sampler(frames);
  const step = (now: number) => {
    const measured = attempt(() => sample(now));
    if (measured) return complete(measured);
    cancel = again(frames, step, complete);
  };
  let cancel = queue(frames, step);
  return () => cancel();
}
/** A browser may revoke scheduling while the loop is active. */
function again(frames: boolean, step: (now: number) => void, done: (result: string) => void) {
  const next = attempt(() => queue(frames, step));
  if (typeof next === 'function') return next;
  done(next);
  return () => undefined;
}
/** The cancellation function also frees a queued frame when a tab is hidden. */
async function benchmark(frames: boolean, signal: AbortSignal): Promise<Measurement> {
  let stop: (() => void) | undefined;
  const start = (done: (r: Measurement | string) => void) => {
    stop = clock(frames, done);
  };
  const result = await bounded(() => new Promise<Measurement | string>(start), signal);
  attempt(() => stop?.());
  const fields = frames ? FRAMES : JAVASCRIPT;
  return typeof result === 'string' ? { values: fields.map(() => result) } : result;
}
/** Run independently of the graphics sample to avoid charging it to frame timing. */
export const framePacing = (signal: AbortSignal) => benchmark(true, signal);
/** Yield between each of the fixed workloads. */
export const javascriptSpeed = (signal: AbortSignal) => benchmark(false, signal);
