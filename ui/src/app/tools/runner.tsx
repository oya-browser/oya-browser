/** Opt-in controls for one test or the full suite. Each page keeps its own two-run comparison. */
'use client';
import { useRef, type ReactNode } from 'react';
import { Copy, Play, RotateCw } from 'lucide-react';
import { HUB } from './catalog';
import { FilesBar } from './files';
import { Groups } from './groups';
import { LocalNote } from './frame';
import type { Id } from './report';
import { Results } from './results';
import { useTest, type Test } from './use-test';
import styles from './tools.module.css';
import lab from './lab.module.css';

/** A fresh run replaces the previous feedback. All counts refer to returned values, never a bot score. */
function status(test: Test) {
  if (test.cancelled) return 'Cancelled · ' + test.completed + ' of ' + test.groups.length + ' complete';
  if (test.copy === 'manual') return 'Clipboard unavailable. Select and copy the results below.';
  if (test.copy === 'copied') return 'Copied';
  if (!test.sequence) return '';
  if (test.running)
    return test.groups.length === 1 ? 'Checking…' : `${test.completed} of ${test.groups.length} complete`;
  if (test.compared) {
    const count = test.changed === 1 ? '1 value changed' : test.changed + ' values changed';
    return test.missing ? count + ' · ' + test.missing + ' missing' : count;
  }
  if (test.groups.length > 1) return `${test.completed} of ${test.groups.length} complete`;
  return singleStatus(test.groups[0].result?.values ?? []);
}

/** A blocked field is useful information. Keep successful measurements readable alongside it. */
function singleStatus(values: string[]) {
  if (values.includes('Timed out')) return 'Keep this tab visible and run again.';
  if (values.includes('Could not verify rendering')) return 'Rendering failed. Try running the test again.';
  if (values.some((v) => v === 'Unavailable' || v === 'Blocked')) return 'Some details are unavailable.';
  return 'Test complete';
}

/** Report progress independently from the button the visitor is using. */
function Feedback({ test }: { /** Current lab snapshot. */ test: Test }) {
  return (
    <>
      <div className={lab.feedback}>
        <span role="status">{status(test)}</span>
        {test.done && test.unavailable > 0 && (
          <label>
            <input type="checkbox" checked={test.only === 'unavailable'} onChange={() => test.toggle('unavailable')} />
            Show unavailable only
          </label>
        )}
        {test.compared && test.changed + test.missing > 0 && (
          <label>
            <input type="checkbox" checked={test.only === 'changes'} onChange={() => test.toggle('changes')} />
            Show changes only
          </label>
        )}
      </div>
      {(test.done || test.cancelled) && (
        <p className={lab.counts}>
          {test.recorded} recorded · {test.unavailable} unavailable
          {test.compared && (test.imported ? ' · Comparing with imported report' : ' · Comparing with previous run')}
        </p>
      )}
    </>
  );
}

/** Preserve focus on the primary control during work and after clearing both runs. */
function Actions({ test }: { /** The report to copy or discard. */ test: Test }) {
  const button = useRef<HTMLButtonElement>(null);
  const all = test.groups.length > 1;
  const Icon = test.sequence ? RotateCw : Play;
  const clear = () => {
    test.clear();
    button.current?.focus();
  };
  return (
    <>
      <div className={styles.actions}>
        <button ref={button} className="btn-primary" type="button" onClick={test.start} aria-disabled={test.running}>
          <Icon aria-hidden="true" size={18} />
          {test.running ? 'Checking…' : test.sequence ? 'Run again' : all ? 'Run all local tests' : 'Run test'}
        </button>
        {test.done && (
          <button type="button" className="btn-ghost" onClick={test.copyResults}>
            <Copy aria-hidden="true" size={18} />{' '}
            {test.only ? 'Copy full report' : all ? 'Copy report' : 'Copy results'}
          </button>
        )}
        {test.running && (
          <button
            type="button"
            className={lab.clear}
            onClick={() => {
              test.cancel();
              button.current?.focus();
            }}
          >
            Cancel
          </button>
        )}
        {test.sequence > 0 && (
          <button type="button" onClick={clear} className={lab.clear}>
            Clear results
          </button>
        )}
      </div>
      <Feedback test={test} />
    </>
  );
}

/** Expose identical text for keyboard or touch selection when automatic copying is unavailable. */
function ManualCopy({ text }: { /** The current report in plain text. */ text: string }) {
  return (
    <textarea
      className={styles.manual}
      aria-label="Results to copy"
      readOnly
      rows={6}
      onFocus={(event) => event.target.select()}
      value={text}
    />
  );
}

/** A compact action area above the always-available individual test links. */
function LabHeader({
  test,
  children,
}: {
  /** Live progress without an overall assessment of browser quality. */ test: Test;
  /** The site's server-rendered wireframe. */ children: ReactNode;
}) {
  return (
    <div className={lab.panel}>
      <div className={lab.overview}>
        <div>
          <h1>{HUB.title}</h1>
          <p>
            {test.groups.length} tests · {test.total} measurements. Run again or compare browsers.
          </p>
          <LocalNote />
          <Actions test={test} />
        </div>
        {children}
      </div>
      <div className={lab.segments} aria-hidden="true">
        {test.groups.map(({ tool, result }) => (
          <span key={tool.id} data-complete={!!result} />
        ))}
      </div>
    </div>
  );
}

/** Server rendering reads only labels. Opening a page never starts a check. */
export function Runner({
  id,
  children,
}: {
  /** No ID selects the full suite. */ id?: Id;
  /** The hub's visual identity. */ children?: ReactNode;
}) {
  const test = useTest(id);
  return (
    <section aria-label={id ? 'Browser test' : 'Browser profile lab'} className={id ? styles.test : undefined}>
      {id ? <Actions test={test} /> : <LabHeader test={test}>{children}</LabHeader>}
      <noscript>Enable JavaScript to run the browser tests.</noscript>
      {test.done && <FilesBar key={test.sequence} test={test} />}
      {test.copy === 'manual' && <ManualCopy text={test.text} />}
      {id ? (
        <Results group={test.groups[0]} test={test} />
      ) : (
        <Groups key={test.sequence ? 'running' : 'idle'} test={test} />
      )}
    </section>
  );
}
