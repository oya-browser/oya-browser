/** A direct time comparison keeps speed claims understandable and separate from audit controls. */

import styles from './comparison.module.css';

/** Reported prior-authorization times, shown with the same unit and explicit comparison labels. */
const FIGURES = [
  ['By hand', '22–26'],
  ['With Oya', 'Under 2'],
];

/** Keep the source next to the measured times and the recording of the same task. */
export function ReportedTime() {
  return (
    <>
      <p className="reported-source">Customers reported how long each case took with and without Oya.</p>
      <div className={styles.time} role="group" aria-labelledby="prior-auth-time-h">
        <h3 id="prior-auth-time-h">Time per prior authorization.</h3>
        <dl>
          {FIGURES.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>
                {value}
                <span> minutes</span>
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </>
  );
}

/** Throughput measures completed tasks per hour, separately from the time per case. */
export function Statement() {
  return (
    <section className="section" id="results" aria-labelledby="results-h">
      <div className="wrap comparison-layout">
        <h2 id="results-h">A prior authorization in under 2 minutes, not 26.</h2>
        <div className="comparison-note" role="group" aria-labelledby="throughput-h">
          <h3 id="throughput-h">Reported throughput</h3>
          <p>Customers report completing 10 to 30 times as many tasks per hour as they could manually.</p>
        </div>
      </div>
    </section>
  );
}
