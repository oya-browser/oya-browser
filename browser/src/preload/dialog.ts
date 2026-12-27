/** Private sandboxed bridge on Oya's static dialog sheet, never on website content. */
import { ipcRenderer } from 'electron';
import { NATIVE_DIALOG, type BoxPresentation, type DialogPresentation } from '../shared/native-dialog.ts';
/** Resolve only known controls from the packaged static sheet. */
const element = (id: string): HTMLElement => document.getElementById(id)!;
/** The app's own question while one is shown; a page dialog leaves this unset. */
let box: BoxPresentation | undefined;
/** Website messages and defaults are text/value only, never interpreted as markup. */
function render(data: DialogPresentation): void {
  for (const key of ['origin', 'title', 'message', 'accept', 'cancel'] as const) element(key).textContent = data[key];
  if (data.dark === false) document.documentElement.dataset.theme = 'light';
  const input = Object.assign(element('value') as HTMLInputElement, { hidden: !data.prompt, value: data.value });
  element('content').hidden = false;
  if (data.box) renderBox(data.box);
  else focusInput(data.prompt, input);
  requestAnimationFrame(() => ipcRenderer.send(NATIVE_DIALOG.READY, data.box ? fittedHeight() : undefined));
}
/** Enter submits prompt text; all other decisions initially focus the safe action. */
function focusInput(prompt: boolean, input: HTMLInputElement): void {
  if (prompt) {
    input.focus();
    input.select();
  } else element('cancel').focus();
}
/** The app's question replaces the page dialog's two fixed buttons with its own choices. */
function renderBox(data: BoxPresentation): void {
  box = data;
  document.documentElement.dataset.kind = data.kind;
  for (const id of ['accept', 'cancel']) element(id).hidden = true;
  for (const id of ['title', 'message']) element(id).hidden = !element(id).textContent;
  renderCheckbox(data);
  const buttons = data.buttons.map((label, index) => choiceButton(data, label, index));
  placeChoices(data, buttons);
  buttons[data.focus]?.focus();
}
/** The tick box is shown only when the asker has one, in the state the asker gave. */
function renderCheckbox(data: BoxPresentation): void {
  element('check').hidden = !data.checkbox;
  element('check-label').textContent = data.checkbox;
  (element('checked') as HTMLInputElement).checked = data.checked;
}
/** One choice: text only, with its full label as the tooltip in case it is too long to fit. */
function choiceButton(data: BoxPresentation, label: string, index: number): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.title = label;
  if (index === data.primary) button.className = 'primary';
  button.addEventListener('click', () => choose(index));
  return button;
}
/** A few choices sit in a row; many (one per passkey account) are stacked, with the way out alone underneath. */
function placeChoices(data: BoxPresentation, buttons: HTMLButtonElement[]): void {
  const stacked = buttons.length > NATIVE_DIALOG.ROW_CHOICES;
  element('choices').hidden = !stacked;
  buttons.forEach((button, index) => element(stacked && index !== data.cancel ? 'choices' : 'buttons').append(button));
}
/** The height the question needs, measured with the scrolling text let out to its full length. */
function fittedHeight(): number {
  document.documentElement.dataset.measure = '';
  const height = Math.ceil(document.body.getBoundingClientRect().height);
  delete document.documentElement.dataset.measure;
  return height;
}
/** Only an explicit submit accepts; Escape and the cancel button preserve the current page. */
function answer(accept: boolean): void {
  ipcRenderer.send(NATIVE_DIALOG.ANSWER, accept, (element('value') as HTMLInputElement).value);
}
/** The app's question is answered by the choice's place in the list, and the tick box's state. */
function choose(index: number): void {
  ipcRenderer.send(NATIVE_DIALOG.ANSWER, index, (element('checked') as HTMLInputElement).checked);
}
/** Keyboard events remain inside the isolated preload and cannot be supplied by a website. */
function wire(): void {
  element('content').addEventListener('submit', submit);
  element('cancel').addEventListener('click', () => answer(false));
  document.addEventListener('keydown', held, true);
  document.addEventListener('keydown', escape);
  ipcRenderer
    .invoke(NATIVE_DIALOG.READ)
    .then(render)
    .catch(() => answer(false));
}
/** A key held down since before a question appeared must not press its button; other keys still repeat, to move and scroll. Tab shows where focus is. */
function held(event: KeyboardEvent): void {
  if (box && event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault();
  // Moving with the keyboard turns the lime button's focus ring on; until then its fill alone marks it when focused.
  if (event.key === 'Tab') document.documentElement.dataset.keys = '';
}
/** Prevent navigation from the form; only its native IPC reply is permitted. */
function submit(event: Event): void {
  event.preventDefault();
  if (!box) answer(true);
}
/** Escape never silently accepts a confirmation or discards unsaved work. */
function escape(event: KeyboardEvent): void {
  if (event.key !== 'Escape' || event.repeat) return;
  event.preventDefault();
  if (box) choose(box.cancel);
  else answer(false);
}
document.addEventListener('DOMContentLoaded', wire, { once: true });
