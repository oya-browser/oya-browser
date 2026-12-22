/**
 * Unit tests for the row under the toolbar: how tall the chrome is with the
 * bookmarks bar or the agent banner in it, and where an agent's hidden page sits.
 */
import { it } from 'node:test';
import assert from 'node:assert/strict';
import { agentPageBounds, chromeHeight } from '../../../../src/main/shell/bookmarks-bar.ts';
import { BOOKMARKS_BAR_HEIGHT, CHROME_HEIGHT } from '../../../../src/main/shell/constants.ts';

/** A config with the bookmarks bar on or off. */
const config = (bookmarksBar: boolean) => ({ values: { ui: { bookmarksBar } } }) as any;
/** The chrome with its row. */
const ROW = CHROME_HEIGHT + BOOKMARKS_BAR_HEIGHT;

it('counts one row for the bookmarks bar, the agent banner, or both', () => {
  assert.equal(chromeHeight(config(false)), CHROME_HEIGHT);
  for (const [bar, agent] of [
    [true, false],
    [false, true],
    [true, true],
  ])
    assert.equal(chromeHeight(config(bar), agent), ROW);
});

it("keeps an agent's hidden page below the banner's row, with the shown page's bottom edge", () => {
  const shown = { x: 0, y: CHROME_HEIGHT, width: 900, height: 700 };
  const kept = agentPageBounds(config(false), shown);
  assert.deepEqual(kept, { ...shown, y: ROW, height: 700 - BOOKMARKS_BAR_HEIGHT });
  assert.deepEqual(agentPageBounds(config(false), kept), kept, 'already below it: unchanged');
});

it('never gives an agent a page with no height', () => {
  assert.equal(agentPageBounds(config(false), { x: 0, y: CHROME_HEIGHT, width: 900, height: 5 }).height, 1);
});
