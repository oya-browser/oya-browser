/** The control guard's lists: the toolbar's Record button is held to the same rule as the pane's. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GUARDED, PAGE_ACTIONS, RECORD_IDS } from '../../../../../src/renderer/features/control/model/constants.ts';
test('both record buttons are guarded and gated, so neither starts a recording under an agent', () => {
  assert.deepEqual(RECORD_IDS, ['record-toggle', 'btn-record']);
  for (const id of RECORD_IDS) {
    assert(PAGE_ACTIONS.includes(id as (typeof PAGE_ACTIONS)[number]), `${id} is gated`);
    assert(GUARDED.split(', ').includes('#' + id), `${id} is guarded`);
  }
});
