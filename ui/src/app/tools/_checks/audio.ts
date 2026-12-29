/** Generate a short offline tone. No audible context, input device or network is involved. */
import { bounded } from './bounded';
import { LEVEL_PLACES, TONE } from './constants';
import { UNAVAILABLE } from './read';
import type { Measurement } from './measurement';

/** Text equivalents for the waveform, in report order. */
export const SOUND = ['Offline rendering', 'Sample rate', 'Samples', 'Peak level', 'RMS level'] as const;

/** A short envelope keeps both ends of the trace at the center line. */
function envelope(ctx: OfflineAudioContext) {
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, 0);
  gain.gain.linearRampToValueAtTime(1, TONE.peakAt);
  gain.gain.linearRampToValueAtTime(0, TONE.samples / TONE.rate);
  gain.connect(ctx.destination);
  return gain;
}

/** Offline context length limits both the rendering work and the size of the returned buffer. */
async function renderTone() {
  const ctx = new OfflineAudioContext(TONE.channels, TONE.samples, TONE.rate);
  const wave = ctx.createOscillator();
  wave.frequency.value = TONE.frequency;
  wave.connect(envelope(ctx));
  wave.start();
  wave.stop(TONE.samples / TONE.rate);
  return ctx.startRendering();
}

/** Reduce for the plot only. Peak and RMS use all samples, including the fades. */
function levels(data: Float32Array) {
  const peak = data.reduce((max, value) => Math.max(max, Math.abs(value)), 0);
  const power = data.reduce((total, value) => total + value * value, 0) / data.length;
  const samples = Array.from(data.filter((_, i) => i % TONE.step === 0));
  return { samples, peak: peak.toFixed(LEVEL_PLACES), rms: Math.sqrt(power).toFixed(LEVEL_PLACES) };
}

/** Keep a reduced trace, never the original signal or audio graph. */
export async function audioTest(signal: AbortSignal): Promise<Measurement> {
  const result = await bounded(renderTone, signal);
  if (typeof result === 'string') return { values: SOUND.map(() => result) };
  const data = result.getChannelData(0).subarray(0, TONE.samples);
  if (!data.length || !data.every(Number.isFinite)) return { values: SOUND.map(() => UNAVAILABLE) };
  const { samples, peak, rms } = levels(data);
  const values = ['Rendered', result.sampleRate + ' Hz', String(data.length), peak, rms];
  return { values, preview: { kind: 'audio', samples } };
}
