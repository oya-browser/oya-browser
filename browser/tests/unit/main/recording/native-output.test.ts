/** Native output validation preserves browser-owned attribution without trusting payload paths. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nativeRecordingOutput } from '../../../../src/main/recording/native-output.ts';
import type { NativeRecordingDocument } from '../../../../src/main/native/index.ts';
/** Authorization-time paths are immutable and independent of renderer output. */
const document = { frames: Object.freeze(['iframe#owned']) } as NativeRecordingDocument;
test('replaces payload frame paths without mutating the payload or authorized document', () => {
  const input = { steps: [{ action: 'type', frames: ['iframe#forged'], text: 'query' }], secrets: ['password'] };
  const output = nativeRecordingOutput(input, document);
  assert.deepEqual(output.steps?.[0].frames, ['iframe#owned']);
  assert.deepEqual(input.steps[0].frames, ['iframe#forged']);
  assert.notEqual(output.steps?.[0].frames, document.frames);
  assert.deepEqual(output.secrets, ['password']);
});
test('rejects malformed steps and secret descriptors rather than coercing them', () => {
  for (const value of [
    null,
    [],
    'text',
    { steps: {} },
    { steps: [null] },
    { steps: [[]] },
    { steps: [{ action: 3 }] },
    { secrets: {} },
    { secrets: [null] },
    { secrets: [{ name: 'password' }] },
  ]) {
    assert.throws(() => nativeRecordingOutput(value, document), /Invalid native recording/);
  }
});
test('accepts empty batches and rejects no valid secret-only batch', () => {
  assert.deepEqual(nativeRecordingOutput({}, document), { steps: undefined });
  assert.deepEqual(nativeRecordingOutput({ secrets: ['password'] }, document), {
    steps: undefined,
    secrets: ['password'],
  });
});
/** A frame the engine cannot name: stock Electron's embedded frames. */
const unnamed = { frames: null, documentId: 'doc-1' } as NativeRecordingDocument;
test('steps from a frame with no path become one warning at the first step, without their secrets', () => {
  const input = {
    steps: [
      { action: 'click', t: 7 },
      { action: 'type', t: 9, text: 'card' },
    ],
    secrets: ['card'],
  };
  const output = nativeRecordingOutput(input, unnamed);
  assert.equal(output.steps?.length, 1);
  assert.deepEqual(
    { action: output.steps?.[0].action, id: output.steps?.[0].id, t: output.steps?.[0].t },
    { action: 'unsupported_frame', id: 'unlocated:doc-1', t: 7 },
  );
  assert.match(String(output.steps?.[0].captureIssue), /inside an embedded frame/);
  assert.equal(output.secrets, undefined);
});
test('a frame with no path that recorded nothing adds no warning', () => {
  assert.deepEqual(nativeRecordingOutput({ secrets: ['card'] }, unnamed), { steps: undefined });
  assert.deepEqual(nativeRecordingOutput({ steps: [] }, unnamed), { steps: undefined });
});
test('a frame with no path still rejects malformed output', () => {
  assert.throws(() => nativeRecordingOutput({ steps: [{ action: 3 }] }, unnamed), /Invalid native recording/);
});
