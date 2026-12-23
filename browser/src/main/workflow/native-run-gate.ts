/** When a run may work: Pause, Continue, step mode, Stop, and whether a person has the browser. */
import timers from 'node:timers/promises';
import type { ValidationControl } from './validation.ts';
import { withinTime } from '../../shared/within-time.ts';
import { NATIVE_VALIDATION } from './constants.ts';
import { NOT_READY, StepError } from './step-error.ts';
/** What the gate tells the run it belongs to. */
interface GateDeps {
  /** Exact application control admission. */ control: ValidationControl;
  /** Publishes the current step's status. */ progress(status: string, said?: object): void;
  /** The person had the browser and gave it back. */ resumed(): void;
}
/** Why work ends once the person pressed Stop. */
const stopped = (): Error => new Error('Run stopped');
/** One run's gate; every native operation passes through `admitted`. */
export class RunGate {
  /** The run's side. */ private readonly deps: GateDeps;
  /** Stop interrupts a pending pause without retaining a timer or command slot. */
  private readonly stop = new AbortController();
  /** Paused between native operations. */ paused = false;
  /** Step mode pauses after each step. */ single: boolean;
  /** Paused wait cancellation. */ private wake?: () => void;
  /** Gives back the command slot the run holds now. */ private finish?: () => void;
  /** `single` starts the run in step mode. */
  constructor(deps: GateDeps, single: boolean) {
    this.deps = deps;
    this.single = single;
  }
  /** Aborted once the person pressed Stop. */
  get signal(): AbortSignal {
    return this.stop.signal;
  }
  /** Resume never reclaims human control automatically. */
  command(command: string): void {
    if (command === 'stop') this.stop.abort();
    if (command === 'pause') this.paused = true;
    if (command === 'resume' || command === 'step') {
      this.paused = false;
      this.single = command === 'step';
    }
    if (!this.paused || this.signal.aborted) this.wake?.();
  }
  /** Every native step rechecks this between awaits. */
  readonly running = (): void => {
    if (this.signal.aborted) throw stopped();
  };
  /** Paused runs consume no command slot. */
  async held(): Promise<void> {
    if (this.paused && !this.signal.aborted)
      await new Promise<void>((resolve) => {
        this.wake = resolve;
      });
    this.wake = undefined;
    this.running();
  }
  /** Before a step: waits there when it has a breakpoint, or the run is paused already. */
  async enter(breakpoint: boolean): Promise<void> {
    this.paused ||= breakpoint;
    if (this.paused) this.deps.progress('paused');
    await this.held();
  }
  /** Pauses inside a step, saying so: without the event Continue would stay off. */
  async waitPaused(said?: object): Promise<void> {
    this.paused = true;
    this.deps.progress('paused', said);
    await this.held();
    this.deps.resumed();
    this.deps.progress('running');
  }
  /** Recheck control before every native operation and balance admission on failures. */
  async admitted<T>(operation: () => Promise<T>): Promise<T> {
    await (this.paused ? this.waitPaused() : this.held());
    const finish = (this.finish = await this.deps.control.beginLocalCommand());
    try {
      this.running();
      return await this.untilStopped(operation());
    } finally {
      finish();
    }
  }
  /**
   * Waits for a page to load, for `ms` at most. A load can outlast a takeover's patience, or never end, so after
   * PAGE_MS the slot goes back and a person can take over. `lent` is told first: from then on the step may send nothing.
   */
  async loading<T>(load: Promise<T>, ms: number, lent: () => void): Promise<T> {
    const over = new AbortController();
    const taken = this.lend(lent, over.signal);
    // Checked as it settles too: the page a person opens the moment they take over must not count.
    const wait = Promise.race([load.then((done) => (this.unlessTaken(), done)), taken]);
    return withinTime(wait, ms, () => new StepError(NOT_READY)).finally(() => over.abort());
  }
  /** Gives the slot back, then ends the wait once a person takes over: the page that loads next may be their own. */
  private async lend(lent: () => void, signal: AbortSignal): Promise<never> {
    await timers.setTimeout(NATIVE_VALIDATION.PAGE_MS, undefined, { signal });
    lent();
    this.finish?.();
    for (;;) {
      this.unlessTaken();
      await timers.setTimeout(NATIVE_VALIDATION.POLL_MS, undefined, { signal });
    }
  }
  /** Throws once a person has the browser. */
  private unlessTaken(): void {
    if (this.deps.control.snapshot().mode === 'human')
      throw new StepError('you took control while its page was loading.');
  }
  /** Changes what is in view only while the run has the browser; a person who took it keeps what they look at. */
  async inView(show: () => void): Promise<void> {
    // Refused: the person has the browser.
    const finish = await Promise.resolve(this.deps.control.beginLocalCommand()).catch(() => undefined);
    try {
      if (finish) show();
    } finally {
      finish?.();
    }
  }
  /**
   * After Stop, work gets a moment to say how it ended, then is left behind: it may be waiting on a stuck page or a
   * long load. Whatever it does next asks `running` first, so nothing more reaches the page.
   */
  private untilStopped<T>(work: Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const leave = (): void => void (timer = setTimeout(() => reject(stopped()), NATIVE_VALIDATION.UNWIND_MS));
      this.signal.addEventListener('abort', leave, { once: true });
      const settled = (): void => (clearTimeout(timer), this.signal.removeEventListener('abort', leave));
      void work.then(resolve, reject).finally(settled);
    });
  }
}
