/** A single trace source drives a plot, a keyboard-accessible cursor and the complete data table. */
import { useState } from 'react';
import { CHART } from './constants';
import styles from './chart.module.css';
/** Trace values are already validated and bounded at import or measurement time. */
type Series = {
  /** Current milliseconds in observation order. */ samples: number[];
  /** Optional aligned comparison. */ prior?: number[];
  /** Label for a saved series. */ compare?: string;
  /** Use meaningful domain labels instead of generic point numbers. */ frames: boolean;
};
/** Keep numeric display consistent across the live region and table. */
const time = (v: number) => Number(v.toFixed(CHART.precision)) + ' ms';
/** Use one scale across both series. */
function points(values: number[], max: number) {
  return values
    .map((n, i) => [(i * CHART.width) / (values.length - 1), CHART.height * (1 - n / max)].join(','))
    .join(' ');
}
/** Axis labels and full text alternatives are HTML so they remain readable at any zoom. */
function Plot({ data, at }: { /** Both series. */ data: Series; /** Cursor index. */ at: number }) {
  const { samples, prior } = data;
  const max = Math.max(1, ...samples, ...(prior ?? []));
  const x = (at * CHART.width) / (samples.length - 1);
  const y = CHART.height * (1 - samples[at] / max);
  return (
    <div className={styles.grid}>
      <div>
        <span>{time(max)}</span>
        <span>0 ms</span>
      </div>
      <svg viewBox={'0 0 ' + CHART.width + ' ' + CHART.height} fill="none" aria-hidden="true">
        <path d={'M0 0V' + CHART.height + 'H' + CHART.width} stroke="currentColor" opacity=".65" />
        {prior && <polyline points={points(prior, max)} stroke="currentColor" strokeWidth="2" strokeDasharray="5 4" />}
        <polyline points={points(samples, max)} stroke="var(--accent-fill)" strokeWidth="2" />
        <path d={'M' + x + ' 0V' + CHART.height} stroke="currentColor" opacity=".8" />
        <circle cx={x} cy={y} r="4" fill="var(--accent-fill)" stroke="var(--night)" />
      </svg>
    </div>
  );
}
/** The table provides every chart value without a mouse or SVG support. */
function SampleTable({ samples, prior, compare, frames }: Series) {
  return (
    <details>
      <summary>All {samples.length} samples</summary>
      <table>
        <thead>
          <tr>
            <th>{frames ? 'Frame' : 'Batch'}</th>
            {prior && <th>{compare}</th>}
            <th>This browser</th>
          </tr>
        </thead>
        <tbody>
          {samples.map((v, i) => (
            <tr key={i}>
              <th scope="row">{i + 1}</th>
              {prior && <td>{time(prior[i])}</td>}
              <td>{time(v)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
/** Native range input supports pointer, touch, arrow keys, Home and End. */
export function Chart(data: Series) {
  const [at, select] = useState(0);
  const { frames, samples, prior, compare } = data;
  const noun = frames ? 'Frame' : 'Batch';
  return (
    <figure className={styles.chart}>
      <figcaption>{frames ? 'Frame intervals' : 'JavaScript batch times'}</figcaption>
      <Plot data={data} at={at} />
      <label>
        {noun} {at + 1} of {samples.length}
        <input
          type="range"
          min={0}
          max={samples.length - 1}
          value={at}
          aria-label={noun + ' sample'}
          aria-valuetext={noun + ' ' + (at + 1) + ', ' + time(samples[at])}
          onChange={(e) => select(e.currentTarget.valueAsNumber)}
        />
      </label>
      <p aria-live="polite">
        <span>This browser · {time(samples[at])}</span>
        {prior && (
          <span>
            {compare} · {time(prior[at])}
          </span>
        )}
      </p>
      <SampleTable {...data} />
    </figure>
  );
}
