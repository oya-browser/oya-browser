/** Workflow vocabulary dispatch through browser-owned native page, DOM, frame and input operations. */
import type { Step } from '../../workflow/index.ts';
import type { PageDriver, DriverTab } from '../actions/driver.ts';
import { actionNavigation, type Waiting } from '../actions/action-navigation.ts';
import { nativeCommand, nativeParams } from './native-actions.ts';
import { clickElement, hoverElement, typeElement, selectElement, type ElementInput } from './native-element-input.ts';
import { targetOperation, type NativeSelection } from './native-target-operations.ts';
import { pressWorkflowKey, watchKey } from './native-keys.ts';
import { pageBound } from './native-read.ts';
import { StepError } from './step-error.ts';
import { nativeValue } from './native-preflight.ts';
import type { WorkflowFile } from './native-files.ts';
/** One admitted step retains run control until all native work settles. */
export interface Execution {
  /** Actual production page devices. */ driver: PageDriver;
  /** Exact run-owned native tab. */ tab: DriverTab;
  /** Immutable step. */ step: Step;
  /** Immutable substitutions. */ vars: Record<string, unknown>;
  /** Exact selected node, for targeted actions. */ selected?: NativeSelection;
  /** Preflight-approved immutable file bytes. */ files: Map<string, WorkflowFile[]>;
  /** Stop and exact-tab fence. */ guard(): void;
  /** Marks the step as possibly done, right before input reaches the page; `false` once the page is known to have ignored it. */
  sent(possibly?: boolean): void;
  /** Wraps a wait for a page to load: bounded, and a person may take over meanwhile. */ loading: Waiting;
}
/** Interchangeable action strategies never accept an arbitrary browser command. */
const ACTIONS: Record<string, (run: Execution) => Promise<void>> = {
  navigate: (run) => command(run, 'navigate'),
  go_back: (run) => command(run, 'back'),
  go_forward: (run) => command(run, 'forward'),
  scroll: (run) => scroll(run),
  click: (run) => clickElement(element(run)),
  double_click: (run) => clickElement(element(run), true),
  hover: (run) => hoverElement(element(run)),
  type: (run) => typeElement(element(run), nativeValue(run.step.text, run.vars)),
  select_option: (run) => selectElement(element(run), nativeValue(run.step.option, run.vars)),
  press_key: (run) => press(run),
  upload_file: (run) => upload(run),
};
/** Typed exact-target input context, with no active-tab lookup. */
function element(run: Execution): ElementInput {
  if (!run.selected) throw Error('Workflow action requires an exact target');
  return { driver: run.driver, target: run.selected, guard: run.guard, sent: run.sent, loading: run.loading };
}
/** One key, after which a navigation it started is waited for. */
async function press(run: Execution): Promise<void> {
  if (run.step.answered) return pressAnswered(run);
  run.sent();
  await pressKey(run);
}
/** The key itself. */
const pressKey = (run: Execution): Promise<unknown> =>
  actionNavigation(
    run.tab.view,
    () => pageBound(pressWorkflowKey(run.driver, run.tab, nativeValue(run.step.key, run.vars))),
    run.loading,
  );
/**
 * An arrow through suggestions, which may not be showing yet. One the page ignored did nothing, so it is tried
 * again; when that cannot be told, the outcome is unknown and it is never pressed twice.
 */
async function pressAnswered(run: Execution): Promise<void> {
  const taken = await watchKey(run.driver, run.tab, run.step);
  run.guard();
  const ignored = await pressIgnored(run, taken);
  run.guard();
  if (ignored) throw new StepError('the page did not respond to the arrow key in time.');
}
/** Presses the key; true only when the page is known to have ignored it. Anything else counts as sent. */
async function pressIgnored(run: Execution, taken: () => Promise<boolean>): Promise<boolean> {
  run.sent();
  await pressKey(run);
  const ignored = !(await taken());
  if (ignored) run.sent(false);
  return ignored;
}
/** Reuse existing navigation protection and native history behavior on the pinned tab. */
async function command(run: Execution, action: string): Promise<void> {
  run.sent();
  const params = nativeParams(run.step, run.vars);
  await run.loading(nativeCommand(run.driver, run.tab, { action, params, guard: run.guard }));
}
/** The page's size is read first, so only the first turn of the wheel makes the step one that is never repeated. */
async function scroll(run: Execution): Promise<void> {
  const guard = (): void => (run.guard(), run.sent());
  await nativeCommand(run.driver, run.tab, { action: 'scroll', params: nativeParams(run.step, run.vars), guard });
}
/** Native isolated FileList assignment is explicit DOM upload semantics, never a claimed native chooser gesture. */
async function upload(run: Execution): Promise<void> {
  const input = element(run);
  const files = run.files.get(run.step.id);
  if (!files) throw Error('Workflow files were not authorized during preflight');
  await targetOperation(input.target, 'file');
  input.guard();
  input.sent();
  await targetOperation(input.target, 'upload', { files });
  input.guard();
}
/** Every emitted operation belongs to the admitted step and exact browser-owned native target. */
export async function executeNative(run: Execution): Promise<void> {
  if (!Object.hasOwn(ACTIONS, run.step.action)) throw Error('Unsupported native workflow action');
  run.guard();
  await ACTIONS[run.step.action](run);
}
