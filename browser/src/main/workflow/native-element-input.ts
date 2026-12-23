/** Native pointer and keyboard actions consume exact isolated node capabilities. */
import type { PageDriver } from '../actions/driver.ts';
import { actionNavigation, type Waiting } from '../actions/action-navigation.ts';
import { nativePointer } from '../input/index.ts';
import type { NativeSelection } from './native-target-operations.ts';
import type { NativePoint } from './native-scope.ts';
import { targetOperation, targetPoint } from './native-target-operations.ts';
import { NATIVE_VALIDATION } from './constants.ts';
import { NOT_READY, StepError } from './step-error.ts';
import { pageBound } from './native-read.ts';
/** Input dispatch remains owned by the admitted run across every asynchronous native boundary. */
export interface ElementInput {
  /** Production native devices. */ driver: PageDriver;
  /** Exact selected node. */ target: NativeSelection;
  /** Stop/tab ownership check. */ guard(): void;
  /** The next line reaches the page: from here the step is never tried again. */ sent(): void;
  /** Wraps the wait for the page a click led to. */ loading: Waiting;
}
/** Move to the exact target, then recheck geometry before a trusted button event. */
async function readyPointer(input: ElementInput): Promise<{ /** Point x. */ x: number; /** Point y. */ y: number }> {
  const point = await paintedPoint(input);
  await input.driver.mouse.move(input.target.scope.tab.view, point.x, point.y, input.guard);
  input.guard();
  const current = await targetPoint(input.target);
  input.guard();
  unchangedPoint(point, current);
  await awaitPointer(input, current);
  return current;
}
/** Trusted native movement must reach the exact child node before any button event is admitted. */
async function awaitPointer(input: ElementInput, point: NativePoint) {
  const deadline = Date.now() + NATIVE_VALIDATION.POINTER_MS;
  while (!(await pointerReady(input, point, deadline)))
    await new Promise((resolve) => setTimeout(resolve, NATIVE_VALIDATION.POLL_MS));
  input.guard();
}
/** Retry movement at the same verified point while nested compositor routing settles. */
async function pointerReady(input: ElementInput, point: NativePoint, deadline: number) {
  input.guard();
  unchangedPoint(point, await targetPoint(input.target));
  input.guard();
  if (await targetOperation<boolean>(input.target, 'pointerReached')) return true;
  input.guard();
  if (Date.now() >= deadline) throw new StepError(NOT_READY);
  nativePointer(input.target.scope.tab.view, { type: 'mouseMove', ...point });
  return false;
}
/** Scrolled cross-process frames must publish compositor hit-test data before native input. */
async function paintedPoint(input: ElementInput) {
  input.guard();
  const point = await targetPoint(input.target, true);
  input.guard();
  // A hidden or stuck page may never paint; nothing was sent yet, so the step can try again.
  await pageBound(input.target.scope.tab.view.webContents.capturePage());
  input.guard();
  await targetOperation(input.target, 'armPointer');
  input.guard();
  return point;
}
/** One native press; its click count is what makes a second one a double-click, without synthetic DOM events. */
function pressAt(input: ElementInput, point: NativePoint, clickCount: number): void {
  input.guard();
  const button = { ...point, button: 'left' as const, clickCount };
  nativePointer(input.target.scope.tab.view, { type: 'mouseDown', ...button });
  nativePointer(input.target.scope.tab.view, { type: 'mouseUp', ...button });
}
/** Clicks, once or twice, and waits for a navigation the click started. */
export async function clickElement(input: ElementInput, double = false): Promise<void> {
  const press = async (): Promise<void> => {
    const point = await readyPointer(input);
    input.sent();
    for (let count = 1; count <= (double ? NATIVE_VALIDATION.DOUBLE_CLICK : 1); count++) pressAt(input, point, count);
  };
  await actionNavigation(input.target.scope.tab.view, press, input.loading);
}
/** Hover uses the native mouse path and rejects covered target owners. */
export async function hoverElement(input: ElementInput): Promise<void> {
  const point = await targetPoint(input.target, true);
  input.guard();
  await input.driver.mouse.move(input.target.scope.tab.view, point.x, point.y, input.guard);
  input.guard();
  await targetOperation(input.target, 'valid');
}
/** Ordinary fields use native editing; browser-specific date controls use their explicit DOM value contract. */
export async function typeElement(input: ElementInput, text: string): Promise<void> {
  const info = await targetOperation<{ /** Native input type. */ type: string }>(input.target, 'editable');
  input.guard();
  if (NATIVE_VALIDATION.VALUE_INPUTS.some((type) => type === info.type)) return setSpecialValue(input, text);
  await clickElement(input);
  await awaitFocus(input);
  await input.driver.keyboard.clear(input.target.scope.tab.view, input.guard);
  await typeCharacters(input, text);
  // No focus check after the last character: a one-time-code box moves on to the next one by itself.
  input.guard();
}
/** Focus is checked in the exact child document after every awaited native edit. */
async function focused(input: ElementInput): Promise<void> {
  input.guard();
  await targetOperation(input.target, 'focused');
  input.guard();
}
/** Explicit special-input assignment follows the same input/change contract as standalone workflow fill. */
async function setSpecialValue(input: ElementInput, text: string): Promise<void> {
  input.guard();
  input.sent();
  await targetOperation(input.target, 'fillValue', { value: text });
  input.guard();
}
/** Native isolated DOM option selection preserves label matching, form events and actual selected value. */
export async function selectElement(input: ElementInput, label: string): Promise<void> {
  await targetOperation(input.target, 'selectable', { value: label });
  input.guard();
  input.sent();
  await targetOperation(input.target, 'select', { value: label });
  input.guard();
}

/** A moved target is never chased after the native pointer has reached a different point. */
function unchangedPoint(
  before: { /** Point x. */ x: number; /** Point y. */ y: number },
  after: { /** Point x. */ x: number; /** Point y. */ y: number },
): void {
  const moved =
    Math.abs(before.x - after.x) > NATIVE_VALIDATION.POINT_TOLERANCE ||
    Math.abs(before.y - after.y) > NATIVE_VALIDATION.POINT_TOLERANCE;
  if (moved) throw new StepError('its target kept moving.');
}
/** Stop and focus loss interrupt long typing runs before another character is emitted. */
async function typeCharacters(input: ElementInput, text: string): Promise<void> {
  for (const char of text) {
    await awaitFocus(input);
    await pageBound(input.driver.keyboard.type(input.target.scope.tab.view, char));
  }
}

/** Cross-process native input acknowledgement may follow an isolated evaluation reply. */
async function awaitFocus(input: ElementInput): Promise<void> {
  const deadline = Date.now() + NATIVE_VALIDATION.FOCUS_MS;
  while (!(await focusReady(input, deadline)))
    await new Promise((resolve) => setTimeout(resolve, NATIVE_VALIDATION.POLL_MS));
}
/** Retry only pending native focus, never changed control. */
async function focusReady(input: ElementInput, deadline: number): Promise<boolean> {
  try {
    await focused(input);
    return true;
  } catch (error) {
    if (!(error instanceof StepError) || Date.now() >= deadline) throw error;
    return false;
  }
}
