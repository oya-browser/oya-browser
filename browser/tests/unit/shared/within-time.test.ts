/** Deadlines only create their own errors when the protected operation has not settled. */
import assert from 'node:assert/strict';
import { it } from 'node:test';
import { withinTime } from '../../../src/shared/within-time.ts';

it('preserves early results and errors without constructing the timeout error', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const timeout = t.mock.fn(() => Error('late'));
  const original = Error('early');
  assert.equal(await withinTime(Promise.resolve('ready'), 1, timeout), 'ready');
  await assert.rejects(withinTime(Promise.reject(original), 1, timeout), (error) => error === original);
  t.mock.timers.tick(1);
  assert.equal(timeout.mock.callCount(), 0);
});

it('keeps string diagnostics for callers that supply a timeout message', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const pending = withinTime(new Promise(() => {}), 1, 'late');
  const rejected = assert.rejects(pending, { message: 'late' });
  t.mock.timers.tick(1);
  await rejected;
});
