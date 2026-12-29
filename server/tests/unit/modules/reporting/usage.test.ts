/** The reasons a desktop may report: each is accepted only beside the tool and outcome that can establish it. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validActivity } from '../../../../src/modules/reporting/usage.ts';

const base = { id: '00000000-0000-4000-8000-000000000000', version: '1.0.416', platform: 'darwin' };

/** Whether a batch holding one tool event with `fields` is accepted. */
const valid = (fields: object) =>
  validActivity({
    ...base,
    events: [{ kind: 'tool', tool: 'click', duration_ms: 0, outcome: 'error', ...fields }],
  } as never);

test('a password lock is accepted only as a refusal', () => {
  assert.ok(valid({ outcome: 'refused', reason: 'password_lock' }));
  assert.equal(valid({ outcome: 'error', reason: 'password_lock' }), false);
  assert.equal(valid({ outcome: 'timeout', reason: 'password_lock' }), false);
});

test('a failed expression is accepted only for browser_eval', () => {
  assert.ok(valid({ tool: 'browser_eval', reason: 'expression_failed' }));
  assert.equal(valid({ tool: 'navigate', reason: 'expression_failed' }), false);
});

test('a failed load is accepted only for navigate', () => {
  assert.ok(valid({ tool: 'navigate', reason: 'load_failed' }));
  assert.equal(valid({ tool: 'click', reason: 'load_failed' }), false);
});
