/**
 * Unit tests for the panel's tab registration: every pane has exactly one
 * home (the row, or under "More"), and each is labelled by the control that opens it.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  INSPECT_PANES,
  MORE_ID,
  MORE_TABS,
  PANES,
  ROW_TABS,
  moreTabFor,
  tabIdFor,
} from '../../../../../src/renderer/app/panel/constants.ts';

describe('panel tabs', () => {
  it('puts Ask, Model, Record and Routines in the row, in that order', () => {
    assert.deepEqual(
      ROW_TABS.map((tab) => tab.label),
      ['Ask', 'Model', 'Record', 'Routines'],
    );
  });

  it('keeps Playbooks and Inspect under More', () => {
    assert.deepEqual(
      MORE_TABS.map((tab) => tab.label),
      ['Playbooks', 'Inspect'],
    );
  });

  it('gives every pane exactly one home: the row, or More', () => {
    const inRow = ROW_TABS.map((tab) => tab.pane);
    for (const pane of PANES) assert.equal(inRow.includes(pane), !moreTabFor(pane), pane);
  });

  it('labels a row pane by its tab, and a pane under More by the More button', () => {
    assert.equal(tabIdFor('model'), 'tool-tab-model');
    assert.equal(tabIdFor('playbooks'), MORE_ID);
    for (const pane of INSPECT_PANES) assert.equal(tabIdFor(pane), MORE_ID);
  });

  it('names Inspect for each of its three tools', () => {
    for (const pane of INSPECT_PANES) assert.equal(moreTabFor(pane)?.label, 'Inspect');
  });
});
