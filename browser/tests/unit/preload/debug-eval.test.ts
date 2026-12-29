/** Exercise the isolated source and result checks without entering a real page. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { debugEvaluate } from '../../../src/preload/debug-eval.ts';
import { BROWSER_DEBUG as C, EvalRejection } from '../../../src/shared/browser-debug.ts';

test('invalid source is rejected before a bridge call and preserves the syntax diagnostic', () => {
  const bridge = { executeInMainWorld: () => assert.fail('invalid source reached the page') };
  for (const input of [undefined, {}, '  ', 'é'.repeat(C.MAX_EXPRESSION / 2 + 1)]) {
    assert.throws(() => debugEvaluate(input, bridge), {
      reason: 'invalid_expression',
      message: 'Invalid JavaScript expression',
    });
  }
  assert.throws(
    () => debugEvaluate('1 +', bridge),
    (error) => {
      assert.ok(error instanceof EvalRejection);
      assert.equal(error.reason, 'invalid_expression');
      assert.throws(() => new Function('return(\n1 +\n);'), { name: 'SyntaxError', message: error.message });
      return true;
    },
  );
});

test('an expression and a multibyte JSON result exactly at their byte limits are accepted', () => {
  const value = 'é'.repeat(C.MAX_JSON / 2 - 1);
  const bridge = { executeInMainWorld: () => JSON.stringify(value) };
  assert.equal(debugEvaluate('1'.padEnd(C.MAX_EXPRESSION), bridge), value);
});

test('one extra byte rejects the result without running the expression again', (t) => {
  const value = 'é'.repeat(C.MAX_JSON / 2 - 1) + 'x';
  const executeInMainWorld = t.mock.fn(() => JSON.stringify(value));
  assert.throws(() => debugEvaluate('1', { executeInMainWorld }), {
    reason: 'json_result_too_large',
    message: 'The JSON result exceeded 64 KiB. The expression ran.',
  });
  assert.equal(executeInMainWorld.mock.callCount(), 1);
});

test('a page exception is the expression failing, under a fixed reason the page cannot choose', () => {
  const failure = Object.assign(new SyntaxError('Invalid JavaScript expression'), { reason: 'invalid_expression' });
  const bridge = {
    executeInMainWorld: () => {
      throw failure;
    },
  };
  assert.throws(
    () => debugEvaluate('1', bridge),
    (error) =>
      error instanceof EvalRejection && error.reason === 'expression_failed' && error.message === failure.message,
  );
});

test('a non-string reply or malformed JSON cannot establish an eval rejection', () => {
  for (const output of [undefined, { reason: 'json_result_too_large' }, '{']) {
    assert.throws(
      () => debugEvaluate('1', { executeInMainWorld: () => output }),
      (error) => error instanceof Error && !(error instanceof EvalRejection),
    );
  }
});
