/**
 * Unit tests for the panel's stylesheet: the tool tabs are styled in one
 * place, so a later rule cannot quietly restyle them again.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const SHEET = readFileSync(path.join(import.meta.dirname, '../../../../../src/renderer/app/panel/panel.css'), 'utf8');

/** How many rules have exactly `selector` as their subject, at any nesting. */
const declared = (selector: string): number =>
  SHEET.split('\n').filter((line) => line.trim() === `${selector} {`).length;

describe('panel.css', () => {
  it('styles the tab row and its tabs once each', () => {
    assert.deepEqual([declared('.dev-panel-header'), declared('.dev-tab'), declared('.dev-tab.active')], [1, 1, 1]);
  });

  it('gives every pane one heading pattern', () => {
    assert.equal(declared('.pane-head'), 1);
  });
});
