/** Label values and their units beside the question each measurement answers. */
import { visible, type Group } from './report';
import type { Test } from './use-test';
import { Evidence } from './previews';
import { Chart } from './chart';
import styles from './tools.module.css';
import lab from './lab.module.css';
/** A previous or imported value is never confused with a missing API. */
function Value({
  row,
  compare,
}: {
  /** One observation. */ row: Group['rows'][number];
  /** Name of the baseline. */ compare?: string;
}) {
  if (!compare) return <dd>{row.value ?? '—'}</dd>;
  return (
    <dd className={lab.difference}>
      <span>
        <small>{compare}</small>
        {row.prior ?? 'Missing'}
      </span>
      <span>
        <small>This browser</small>
        {row.value}
      </span>
    </dd>
  );
}
/** All text is useful before a test runs. Symbols and time values keep their units on screen. */
function Caption({ row }: { /** Fixed, trusted explanation. */ row: Group['rows'][number] }) {
  const displayUnit = [
    'ms',
    'px',
    'CSS px',
    'bits',
    'Hz',
    'bytes',
    'Mb/s',
    'minutes',
    'vectors',
    'slots',
    'threads',
    'pixels',
    'samples',
    'contacts',
    'entries',
  ].includes(row.unit);
  return (
    <dt>
      <span>{row.label}</span>
      {displayUnit && <span className={lab.unit}> ({row.unit})</span>}
      <p>{row.note}</p>
    </dt>
  );
}
/** Present both readings on wide screens with a stacked, labelled view on phones. */
export function Results({
  group,
  test,
}: {
  /** Static definition and observed values. */ group: Group;
  /** Scope of the current and previous snapshots. */ test: Test;
}) {
  const preview = group.result?.preview;
  const compare = test.compared ? (test.imported ? 'Imported report' : 'Previous run') : undefined;
  const rows = group.rows.filter((r) => visible(r, test.only, group.tool.id, test.groups.length === 1));
  const trace = group.result?.trace;
  return (
    <>
      {trace && (
        <Chart
          key={test.sequence}
          samples={trace}
          prior={test.compared ? group.baseline : undefined}
          compare={compare}
          frames={group.tool.id === 'frames'}
        />
      )}
      <div className={lab.readings} data-preview={!!preview}>
        <Evidence data={preview} />
        <dl aria-label="Test results" aria-busy={test.running && !group.result} className={styles.results}>
          {rows.map((row) => (
            <div key={row.id} data-changed={row.changed || row.missing} data-compare={!!compare}>
              <Caption row={row} />
              <Value row={row} compare={compare} />
            </div>
          ))}
        </dl>
      </div>
    </>
  );
}
