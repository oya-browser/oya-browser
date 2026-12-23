/** Native workflow validation: run-owned tabs, admitted commands, no worker or debugging protocol. */
import timers from 'node:timers/promises';
import type { Draft, Step } from '../../workflow/index.ts';
import { redact, normalizeDraft } from '../../workflow/index.ts';
import type { DriverTab, PageDriver } from '../actions/driver.ts';
import type { RunOptions, ValidationControl, ValidationSession } from './validation.ts';
import type { WorkerMessage } from './runs.ts';
import { VALIDATION, NATIVE_VALIDATION } from './constants.ts';
import { nativePreflight, nativeValues, nativeValue } from './native-preflight.ts';
import type { TargetRead } from './native-target.ts';
import { NativeTargets, type Selection } from './native-run-targets.ts';
import { evidenceOmitted, failureMessage, mismatchReason, missReason } from './native-report.ts';
import { nativeAssertion } from './native-actions.ts';
import { executeNative } from './native-executor.ts';
import { StepError, waitReason } from './step-error.ts';
import { awaitPerson, checkIn } from './native-person.ts';
import { RunTabs } from './native-run-tabs.ts';
import { workflowFiles, type WorkflowFile } from './native-files.ts';
/** Composition root supplies only protected tabs and production native page actions. */
export interface NativeValidationDeps {
  /** Normalized saved workflow. */ draft: Draft;
  /** Explicit run controls and variable values. */ options: RunOptions;
  /** Existing workspace event sink. */ event(message: WorkerMessage): void;
  /** Exact application control admission. */ control: ValidationControl;
  /** Existing production native actions. */ driver: PageDriver;
  /** Actual native tabs, not debugging target ids. */ tabs(): DriverTab[];
  /** Opens a protected automation tab. */ createTab(url: string): number;
  /** Closes prior run tabs. */ closeTab(id: number): void;
  /** Tabs retained after completion for inspection. */ leftOpen?: Set<number>;
}
/** Timer waits are rechecked against stop/control before native work. */
const delay = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
/** One run owns its controls and tab identities; no application active tab is used. */
class NativeValidation {
  /** Composition dependencies. */ private readonly deps: NativeValidationDeps;
  /** Locator resolution and repair reporting. */
  private readonly targets: NativeTargets;
  /** Preflight-approved bounded file snapshots. */
  private readonly files: Map<string, WorkflowFile[]>;
  /** Fully resolved variables. */ private readonly vars: Record<string, unknown>;
  /** The run's own tabs. */ private readonly tabs: RunTabs;
  /** Paused between native operations. */ private paused = false;
  /** Stop interrupts a pending pause without retaining a timer or command slot. */
  private readonly stop = new AbortController();
  /** Step mode pauses after each step. */ private single = false;
  /** Balanced client ownership. */ private finished = false;
  /** Current step may have changed the site. */ private inputIssued = false;
  /** Current failure attribution. */ private current?: Step;
  /** Paused wait cancellation. */ private wake?: () => void;
  /** Preflight completes before browser ownership is acquired. */
  constructor(deps: NativeValidationDeps, vars: Record<string, unknown>, files: Map<string, WorkflowFile[]>) {
    this.deps = deps;
    this.files = files;
    this.tabs = new RunTabs(deps);
    this.targets = new NativeTargets(deps, vars);
    this.vars = vars;
    this.single = deps.options.command === 'step';
  }
  /** Schedule execution after the workspace receives run controls. */
  start(): ValidationSession {
    this.deps.control.localClient(1);
    setImmediate(() => void this.run());
    return { control: (command) => this.command(command), dispose: () => this.command('stop') };
  }
  /** Resume never reclaims human control automatically. */
  private command(command: string): void {
    if (this.finished) return;
    if (command === 'stop') this.stop.abort();
    if (command === 'pause') this.paused = true;
    if (command === 'resume' || command === 'step') {
      this.paused = false;
      this.single = command === 'step';
    }
    if (!this.paused || this.stop.signal.aborted) this.wake?.();
  }
  /** Redact every event using all string variable values. */
  private emit(message: WorkerMessage): void {
    const secrets = Object.values(this.vars).filter((v): v is string => typeof v === 'string');
    this.deps.event(redact(message, secrets));
  }
  /** Preserve the workspace event contract. */
  private progress(status: string, said: object = {}): void {
    const event = { at: Date.now(), kind: 'step', stepId: this.current?.id, status, ...said };
    const synthetic = status === 'passed' && ['select_option', 'upload_file'].includes(this.current?.action || '');
    this.emit({ type: 'event', event: { ...event, ...(synthetic ? { inputEvents: 'synthetic' } : {}) } });
  }
  /** Paused runs consume no command slot. */
  private async held(): Promise<void> {
    if (this.paused && !this.stop.signal.aborted)
      await new Promise<void>((resolve) => {
        this.wake = resolve;
      });
    this.wake = undefined;
    this.running();
  }
  /** Pauses inside a step, saying so: without the event Continue would stay off. */
  private async waitPaused(said?: object): Promise<void> {
    this.paused = true;
    this.progress('paused', said);
    await this.held();
    this.progress('running');
  }
  /** Recheck control before every native operation and balance admission on failures. */
  private async admitted<T>(operation: () => Promise<T>): Promise<T> {
    await (this.paused ? this.waitPaused() : this.held());
    const finish = await this.deps.control.beginLocalCommand();
    try {
      this.running();
      return await operation();
    } finally {
      finish();
    }
  }
  /** Every native step rechecks this between awaits. */
  private readonly running = (): void => {
    if (this.stop.signal.aborted) throw new Error('Run stopped');
  };
  /** Run in order; never resubmit a possibly completed input action. */
  private async run(): Promise<void> {
    const result = await this.outcome();
    await this.targets.dispose();
    this.finished = true;
    this.deps.control.localClient(-1);
    this.emit(result);
  }
  /** Convert failures into a terminal report before releasing run ownership. */
  private async outcome(): Promise<WorkerMessage> {
    try {
      return await this.complete();
    } catch (error) {
      return this.fail(error);
    }
  }
  /** Success is reported only after all enabled steps acknowledge completion. */
  private async complete(): Promise<WorkerMessage> {
    await this.admitted(() => this.tabs.prepare(this.running));
    await this.steps();
    await this.endClear();
    const assertions = this.deps.draft.steps.filter((s) => s.enabled && s.action.startsWith('assert_')).length;
    return { type: 'finished', status: 'succeeded', assertions };
  }
  /** Preserve breakpoint, step and run-to controls at boundaries. */
  private async steps(): Promise<void> {
    for (const step of this.deps.draft.steps.filter((s) => s.enabled)) await this.step(step);
  }
  /** One completed step may pause its successor without repeating a breakpoint on resume. */
  private async step(step: Step): Promise<void> {
    Object.assign(this, { current: step, inputIssued: false, paused: this.paused || step.breakpoint });
    if (this.paused) this.progress('paused');
    await this.held();
    this.progress('running');
    await this.execute(step);
    this.progress('passed');
    if (this.deps.options.evidence) this.emit(evidenceOmitted(step.id));
    if (this.single || step.id === this.deps.options.runTo) this.paused = true;
  }
  /** A run that ends on a bot check did not get where the recording did: it waits for the person like any other step. */
  private async endClear(): Promise<void> {
    this.inputIssued = false;
    if (await this.askedPerson(this.tabs.all())) this.progress('passed');
  }
  /** Whether one of `tabs` made the run wait for a person to answer a bot check. */
  private askedPerson(tabs: DriverTab[]): Promise<boolean> {
    return awaitPerson(tabs, this.stop.signal, (said) => this.waitPaused(said));
  }
  /** Unknown input outcomes are distinct from inspection failures. */
  private fail(error: unknown): WorkerMessage {
    const sent = this.inputIssued;
    const status = sent ? 'outcome-unknown' : this.stop.signal.aborted ? 'stopped' : 'failed';
    this.progress(status);
    const said = failureMessage(error, this.deps.draft, this.current, sent);
    return { type: 'finished', status, stepId: this.current?.id, error: status === 'stopped' ? 'Run stopped' : said };
  }
  /** Checkpoints release the gate for the human. */
  private async execute(step: Step): Promise<void> {
    if (step.action === 'checkpoint') {
      this.paused = true;
      this.progress('paused');
      return this.held();
    }
    await pace(this.deps.options.slowMo, this.stop.signal);
    if (step.action === 'pause') return timers.setTimeout(step.ms, undefined, { signal: this.stop.signal });
    await this.poll(step);
  }
  /**
   * Tries until the step's timeout, but never again once input may have reached the page. A page still sliding,
   * covered by its own spinner or redrawing itself is waited for, the way a person would.
   */
  private async poll(step: Step): Promise<void> {
    let deadline = Date.now() + step.timeout;
    for (;;) {
      if (await this.askedPerson([this.tabs.of(step)])) deadline = Date.now() + step.timeout;
      const reason = await this.admitted(() => this.tried(step));
      if (!reason) return;
      if (Date.now() >= deadline && !checkIn([this.tabs.of(step)])) throw new StepError(reason);
      await delay(NATIVE_VALIDATION.POLL_MS);
    }
  }
  /** One attempt: '' when the step is done, or why to try again. Throws when trying again is wrong or useless. */
  private async tried(step: Step): Promise<string> {
    try {
      return await this.attempt(step);
    } catch (error) {
      if (this.inputIssued || this.stop.signal.aborted) throw error;
      this.tabs.of(step);
      return waitReason(error);
    }
  }
  /** Read and dispatch within one admission; '' when done, else what was not there yet. */
  private async attempt(step: Step): Promise<string> {
    const tab = this.tabs.of(step);
    const selected = await this.targets.select(step, tab);
    this.running();
    this.tabs.of(step);
    if (step.candidates.length && !selected) return missReason(this.targets.matches);
    if (step.action.startsWith('assert_') || step.action === 'wait') return this.assertion(step, selected?.read);
    await this.input(step, selected);
    return '';
  }
  /** Assertions never dispatch input and may therefore be retried. */
  private assertion(step: Step, read?: TargetRead): string {
    const expected = nativeValue(step.expected, this.vars);
    const url = this.tabs.of(step).view.webContents.getURL();
    return nativeAssertion(step, expected, read, url) ? '' : mismatchReason(step.action, url, expected);
  }
  /** Dispatch once; from the first event that may reach the page, a failure leaves the outcome unknown. */
  private async input(step: Step, selected?: Selection): Promise<void> {
    const guard = (): void => (this.running(), void this.tabs.of(step));
    const sent = (): void => void (this.inputIssued = true);
    const [{ vars, files }, tab] = [this, this.tabs.of(step)];
    await executeNative({ driver: this.deps.driver, tab, step, vars, selected, files, guard, sent });
  }
}
/** Slow playback and explicit pauses both release promptly when the run stops. */
async function pace(value: unknown, signal: AbortSignal) {
  const slowMo = Math.min(Math.max(Number(value) || 0, 0), VALIDATION.MAX_SLOW_MO_MS);
  if (slowMo) await timers.setTimeout(slowMo, undefined, { signal });
}

/** Unsupported drafts are refused before any browser side effect. */
export async function validateNative(input: NativeValidationDeps): Promise<ValidationSession> {
  const deps = snapshot(input);
  const vars = nativeValues(deps.draft, deps.options);
  nativePreflight(deps.draft, vars);
  const files = await workflowFiles(deps.draft, vars);
  if (deps.control.snapshot().mine || deps.control.snapshot().mode === 'human') await deps.control.change('return');
  return new NativeValidation(deps, vars, files).start();
}

/** Preserve immutable run semantics before the first asynchronous ownership change. */
function snapshot(input: NativeValidationDeps): NativeValidationDeps {
  return { ...input, draft: normalizeDraft(structuredClone(input.draft)), options: structuredClone(input.options) };
}
