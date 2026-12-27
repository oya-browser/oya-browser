/** Private browser-owned dialog bridge; never installed in website content. */
export const NATIVE_DIALOG = {
  READ: 'oya:native-dialog:read',
  READY: 'oya:native-dialog:ready',
  ANSWER: 'oya:native-dialog:answer',
  WIDTH: 480,
  HEIGHT: 352,
  /** A question's sheet is fitted to its text, between these. */
  MIN_HEIGHT: 200,
  MAX_HEIGHT: 560,
  LOAD_TIMEOUT_MS: 10000,
  /** A key already held down when a question appears must not answer it: answers this soon after showing are dropped. */
  ARM_MS: 400,
  /** More choices than this are stacked as a list, with the way out alone underneath. */
  ROW_CHOICES: 3,
} as const;
/** A question the app itself asks: any number of choices, where a page dialog has exactly two. */
export interface BoxPresentation {
  /** The choices, in the asker's order. */
  buttons: string[];
  /** The lime choice: the one that goes ahead, which is not always the one Enter answers. */
  primary: number;
  /** The choice focused when the sheet opens, so the one Enter answers: the asker's default, often the safe one. */
  focus: number;
  /** What Escape or closing the sheet answers. */
  cancel: number;
  /** Shown by the header mark alone; the text never changes colour. */
  kind: '' | 'warning' | 'error';
  /** A tick box's label, or empty for none. */
  checkbox: string;
  /** The tick box's first state. */
  checked: boolean;
}
/** Minimal text-only presentation data; no engine callback crosses IPC. */
export interface DialogPresentation {
  /** Actual frame origin, displayed as text. */
  origin: string;
  /** Browser-owned heading. */
  title: string;
  /** Website message, displayed as text only. */
  message: string;
  /** Only prompts show an editable field. */
  prompt: boolean;
  /** Initial field value, not an implicit answer. */
  value: string;
  /** Explicit positive action. */
  accept: string;
  /** Safe default action. */
  cancel: string;
  /** The app's theme; a sheet that is not told stays dark, as it was before it followed the theme. */
  dark?: boolean;
  /** Present when the app asks; absent for a web page's alert, confirm or prompt. */
  box?: BoxPresentation;
}
