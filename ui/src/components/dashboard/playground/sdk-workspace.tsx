/** Edit a project-scoped SDK script alongside its live cloud browser and console. */
import { Monitor, Play, Square, Terminal } from 'lucide-react';
import { NOTES_NOTICE, type useExamples } from './examples';
import { usesNotes } from './script';
import ExampleSelect from './example-select';
import { BODY_OFFSET } from './standalone';
import PageHeading from '../page-heading';
import { CloudLive, type Cloud } from './cloud-live';
import CopyExample from './copy-example';
import type { CloudState } from './cloud-session';
import { PanePicker, useWorkspacePanes } from './workspace-panes';

/** The dashboard retains the source and session across visits. */
interface Props {
  /** Current project credential. */ apiKey: string;
  /** Project-owned cloud browser. */ cloud: Cloud;
  /** Current project drafts and selected example. */ examples: ReturnType<typeof useExamples>;
}

/** The editor documents its supported calls and exposes a complete standalone export. */
function Editor({ examples, visible }: Pick<Props, 'examples'> & { /** Selected pane. */ visible: boolean }) {
  const { source, edit, selected, select } = examples;
  return (
    <section id="sdk-code" className="sdk-code" aria-labelledby="sdk-code-heading" hidden={!visible}>
      <ExampleSelect selected={selected} select={select} />
      <div className="sdk-document">
        <CopyExample key={selected} source={source} edit={edit} />
      </div>
      <details>
        <summary>Supported JavaScript</summary>
        <p>
          Use <code>const</code>, strings and <code>await</code>. Open a URL with <code>browser.goto(url)</code> or{' '}
          <code>browser.openTab(url)</code>, or list tabs with <code>browser.tabs()</code>.
        </p>
        <p>
          Give the agent a task with <code>browser.ask(prompt)</code>. Pass <code>{'{ data }'}</code> it can read or{' '}
          <code>{'{ secrets }'}</code> it types without seeing. <code>browser.toPlaybook(name)</code> saves the task and{' '}
          <code>browser.play(name)</code> repeats it.
        </p>
        <p>
          <code>waitForTab(id)</code> waits for a tab you opened. Print its <code>title</code>, <code>url</code> or{' '}
          <code>id</code> with <code>console.log(...)</code>.
        </p>
      </details>
    </section>
  );
}

/** Report browser lifetime separately from the text printed by the program. */
function runStatus(state: CloudState) {
  const labels = {
    idle: '',
    starting: 'Starting browser…',
    running: 'Running…',
    stopping: 'Stopping browser…',
    finished: state.stopped
      ? 'Stopped. Browser closed.'
      : state.closed
        ? 'Browser closed.'
        : state.error
          ? 'Run failed.'
          : '',
    cleanupFailed: 'Browser cleanup needs attention.',
  };
  return labels[state.phase];
}

/** A single, stable execution control owns the whole browser lifecycle. */
function ExecutionBar({
  compact,
  notice,
  enabled,
  active,
  play,
  stop,
}: {
  /** On a phone this toolbar serves all three panes. */ compact: boolean;
  /** Describe live account creation before a run, including on small screens. */ notice: string;
  /** The project and source are ready for another Play. */ enabled: boolean;
  /** A run is starting or going on. */ active: boolean;
  /** Capture the current source. */ play: () => void;
  /** End the run and close its browser. */ stop: () => void;
}) {
  return (
    <>
      {notice && <p id="sdk-notice">{notice}</p>}
      <header className="sdk-bar sdk-execution">
        <h2>
          <Monitor aria-hidden="true" />
          {compact ? 'Cloud session' : 'Live view'}
        </h2>
        <div className="sdk-controls">
          <button
            type="button"
            className="btn-primary sdk-run"
            aria-describedby={notice ? 'sdk-notice' : undefined}
            aria-disabled={!enabled || undefined}
            onClick={enabled ? play : undefined}
          >
            <Play aria-hidden="true" />
            Play
          </button>
          <button
            type="button"
            className="btn-ghost sdk-run"
            aria-disabled={!active || undefined}
            onClick={active ? stop : undefined}
          >
            <Square aria-hidden="true" />
            Stop
          </button>
        </div>
      </header>
    </>
  );
}

/** Keep stdout separate from execution errors, including output printed before a failure. */
function Output({
  job,
  visible,
}: {
  /** Current submission. */ job: CloudState;
  /** Selected pane. */ visible: boolean;
}) {
  return (
    <section id="sdk-output" className="sdk-results" aria-labelledby="sdk-output-heading" hidden={!visible}>
      <header className="sdk-bar">
        <h2 id="sdk-output-heading">
          <Terminal aria-hidden="true" />
          Output
        </h2>
        <span className="sdk-phase" aria-hidden="true">
          {job.phase === 'finished' && !job.error && !job.output && !job.stopped
            ? 'Completed with no output.'
            : runStatus(job)}
        </span>
      </header>
      {job.example && <p className="sdk-output-source">{job.example}</p>}
      <div className="sdk-transcript" aria-label="Run output">
        {job.phase === 'idle' && (
          <p>
            Values printed by <code>console.log()</code> appear here.
          </p>
        )}
        {job.output && <pre>{job.output}</pre>}
        {job.error && (
          <p role="alert">
            {job.error.replace(/^Line (\d+),/, (_, line) => 'Line ' + (Number(line) + BODY_OFFSET) + ',')}
          </p>
        )}
      </div>
    </section>
  );
}

/** Pane switches change presentation without replacing the editor or cancelling a submission. */
export default function SdkWorkspace(p: Props) {
  const { measure, compact, pane, select, hidden, stream } = useWorkspacePanes();
  const job = p.cloud.state;
  const available = ['idle', 'finished', 'cleanupFailed'].includes(job.phase);
  const enabled = !!(p.apiKey && p.examples.source.trim() && p.cloud.owner && available);
  const play = () => {
    const pending = p.cloud.owner?.play(p.examples.source, p.examples.selected);
    if (!pending) return;
    select('live');
    void pending.then(() => select('output'));
  };
  const editor = <Editor key="editor" examples={p.examples} visible={!hidden('code')} />;
  const session = (
    <div key="session" className="sdk-session">
      <ExecutionBar
        compact={!!compact}
        notice={
          usesNotes(p.examples.source) ? (p.apiKey ? NOTES_NOTICE : 'Choose a project with cloud browser access.') : ''
        }
        enabled={enabled}
        active={['starting', 'running'].includes(job.phase)}
        play={play}
        stop={() => p.cloud.owner?.cancel()}
      />
      {job.cleanupError && (
        <p className="sdk-error" role="alert">
          {job.cleanupError}
        </p>
      )}
      <p
        className={compact && pane !== 'output' ? 'sdk-mobile-status' : 'sr-only'}
        role="status"
        aria-label="Execution status"
      >
        {runStatus(job)}
      </p>
    </div>
  );
  return (
    <div className="project-frame sdk-page">
      <PageHeading title="SDK Playground" description="Edit JavaScript and run it in your own Oya cloud browser." />
      <div ref={measure} className="sdk-workspace" data-compact={compact || undefined}>
        {compact && <PanePicker pane={pane} select={select} />}
        {compact ? [session, editor] : [editor, session]}
        <CloudLive cloud={p.cloud} apiKey={p.apiKey} visible={!hidden('live')} stream={stream} />
        <Output job={job} visible={!hidden('output')} />
      </div>
    </div>
  );
}
