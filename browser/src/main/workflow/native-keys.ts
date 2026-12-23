/** Workflow keyboard input shares the native agent command implementation. */
import type { PageDriver, DriverTab } from '../actions/driver.ts';
import type { Step } from '../../workflow/index.ts';
import { workflowScope } from './native-scope.ts';
import { nativeChord, pressNativeChord, type NativeChord } from '../input/index.ts';
/** Preserve the published workflow key shape. */
export type WorkflowKey = NativeChord;
/** Preserve workflow validation diagnostics while using the shared native parser. */
export function workflowKey(value: string): WorkflowKey {
  try {
    return nativeChord(value);
  } catch (error) {
    throw Error(String((error as Error).message).replace('native page', 'native workflow'), { cause: error });
  }
}
/** One native key chord directed at the exact run-owned tab. */
export async function pressWorkflowKey(driver: PageDriver, tab: DriverTab, value: string): Promise<void> {
  await pressNativeChord(driver.keyboard, tab.view, value);
}
/** Where the isolated world keeps the watched key press; pages cannot see it. */
const WATCHED = '__oyaWatchedKey';
/** Keeps the next trusted press of `key`; a newer watch retires this one. */
const watchScript = (key?: string): string => `(()=>{const w=globalThis.${WATCHED}={key:${JSON.stringify(key)}};
const done=()=>removeEventListener('keydown',seen,true);
const seen=e=>{if(w!==globalThis.${WATCHED})return done();if(e.isTrusted&&e.key===w.key){w.event=e;done();}};
addEventListener('keydown',seen,true);return true;})()`;
/** Watches for the step's key; the answer tells whether the page took it, and throws when it never arrived. */
export async function watchKey(driver: PageDriver, tab: DriverTab, step: Step): Promise<() => Promise<boolean>> {
  const scope = await workflowScope(driver, tab, step.frames);
  await scope.evaluate(watchScript(step.key));
  return async () => {
    const taken = await scope.evaluate<boolean | null>(`globalThis.${WATCHED}?.event?.defaultPrevented??null`);
    if (taken === null) throw Error('The arrow key never reached the page');
    return taken;
  };
}
