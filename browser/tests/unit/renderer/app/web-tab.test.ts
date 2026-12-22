/**
 * Unit tests for src/renderer/app/web-tab.ts: from a page the shell draws,
 * recording and picking go back to the web tab the person was on last (a new
 * one when it is gone) with the panel on Record; on a web tab nothing moves.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { WebTabReturn } from '../../../../src/renderer/app/web-tab.ts';

/** A tab on the strip. */
const tab = (id: number, active: boolean, collection?: string): any => ({ id, active, collection });

/** The way back over a bridge and a panel that record their calls. */
function setup() {
  const calls: unknown[][] = [];
  const bridge = {
    activateTab: async (id: number) => void calls.push(['activate', id]),
    newTab: async () => (calls.push(['new']), 9),
  };
  const panel = { open: async (pane: string) => void calls.push(['panel', pane]) };
  return { calls, back: new WebTabReturn({ bridge, panel } as any) };
}

describe('WebTabReturn', () => {
  it('does nothing on a web tab', async () => {
    const { calls, back } = setup();
    back.see([tab(1, true)]);
    await back.go();
    assert.deepEqual(calls, []);
  });

  it('returns from the workflows page to the last web tab, with the panel on Record', async () => {
    const { calls, back } = setup();
    back.see([tab(1, true), tab(2, false)]);
    back.see([tab(1, false), tab(2, false), tab(3, true, 'workflows')]);
    await back.go();
    assert.deepEqual(calls, [
      ['activate', 1],
      ['panel', 'record'],
    ]);
  });

  it('opens a new tab when the last web tab was closed, or there never was one', async () => {
    const { calls, back } = setup();
    back.see([tab(1, true)]);
    back.see([tab(3, true, 'workflows')]);
    await back.go();
    assert.deepEqual(calls, [['new'], ['panel', 'record']]);
  });
});
