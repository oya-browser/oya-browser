/**
 * Unit tests for src/main/tabs/shell-page.ts: a page the shell draws opens
 * once per window, is selected when it is already open, carries its identity
 * as tab metadata, and is refused while an agent holds the browser.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { showShellPage } from '../../../../src/main/tabs/shell-page.ts';

/** A strip that records what was opened and selected. */
function setup(mayAct = true) {
  const list: any[] = [];
  const tabs = {
    list,
    activeTabId: 0,
    createTab: (url: string) => list.push({ id: list.length + 1, url, home: true }),
    find: (id: number) => list.find((tab) => tab.id === id),
    activateTab: (id: number) => void (tabs.activeTabId = id),
  };
  const refuse = () => {
    if (!mayAct) throw Error('An agent is using this browser');
  };
  const deps: any = { tabs, persona: { partitionName: () => 'persist:one' }, agentTab: { requireFor: refuse } };
  return { deps, list, tabs };
}

describe('showShellPage', () => {
  it('opens the workflows page as a tab the shell draws, named and owned by the profile', () => {
    const { deps, list, tabs } = setup();
    showShellPage(deps, 'workflows');
    const page = {
      collection: 'workflows',
      libraryPartition: 'persist:one',
      title: 'Workflows',
      url: 'oya://workflows',
    };
    assert.deepEqual(list, [{ id: 1, home: true, ...page }]);
    assert.equal(tabs.activeTabId, 1);
  });

  it('selects the page already open rather than opening a second', () => {
    const { deps, list, tabs } = setup();
    showShellPage(deps, 'workflows');
    showShellPage(deps, 'history');
    showShellPage(deps, 'workflows');
    assert.equal(list.length, 2);
    assert.equal(tabs.activeTabId, 1);
  });

  it('opens nothing while an agent holds the browser', () => {
    const { deps, list } = setup(false);
    assert.throws(() => showShellPage(deps, 'workflows'), /agent/);
    assert.equal(list.length, 0);
  });
});
