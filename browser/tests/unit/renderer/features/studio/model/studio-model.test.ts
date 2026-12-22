/** The toolbar's Record button reads from the studio's state: one button starts and ends a demonstration. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  recordButtonLook,
  type StudioState,
} from '../../../../../../src/renderer/features/studio/model/studio-model.ts';
/** A studio state whose draft is in `phase`. */
const state = (phase: string | null, busy = false, steps: unknown[] = [], saved = false) =>
  ({ busy, snapshot: phase && { draft: { phase, steps }, run: null, issues: [], saved } }) as unknown as StudioState;
test('before anything is recorded the button offers Record, naming the shortcut for the platform', () => {
  assert.deepEqual(recordButtonLook(state('idle'), 'MacIntel'), {
    recording: false,
    busy: false,
    label: 'Record',
    title: 'Record this tab (⌘⌥R)',
  });
  assert.equal(recordButtonLook(state('idle'), 'Win32').title, 'Record this tab (Ctrl+Alt+R)');
});
test('while recording the same button reads Stop', () => {
  const look = recordButtonLook(state('recording'), 'MacIntel');
  assert.deepEqual([look.recording, look.label, look.title], [true, 'Stop', 'Stop recording (⌘⌥R)']);
});
test('while a start is under way the button says so', () => {
  const look = recordButtonLook(state('idle', true), 'MacIntel');
  assert.deepEqual([look.busy, look.label, look.title], [true, 'Record', 'Starting recording…']);
});
test('before the studio has loaded the button still offers Record', () => {
  assert.equal(recordButtonLook(state(null), 'MacIntel').label, 'Record');
});
test('a captured workflow not yet saved reads Resume, and Record again once it is saved', () => {
  assert.equal(recordButtonLook(state('idle', false, [{}]), 'MacIntel').label, 'Resume');
  assert.equal(recordButtonLook(state('idle', false, [{}], true), 'MacIntel').label, 'Record');
});
