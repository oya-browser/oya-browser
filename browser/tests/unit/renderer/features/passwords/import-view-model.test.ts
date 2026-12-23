/** What the import row says for each ending, and that every ending reopens the saved list. */
import assert from 'node:assert/strict';
import { it } from 'node:test';
import {
  importFailure,
  importText,
  PasswordImportViewModel,
} from '../../../../../src/renderer/features/passwords/import-view-model.ts';

const none = { address: 0, username: 0, password: 0 };
const counts = { added: 0, updated: 0, unchanged: 0, skipped: none };

it('says what was saved, what was left out and why, then what agents have', () => {
  const skipped = { address: 1, username: 1, password: 0 };
  assert.equal(
    importText({ added: 12, updated: 3, unchanged: 0, skipped, agents: { sites: 9 } }),
    '12 added, 3 updated, 2 skipped (1 without a usable username, 1 without a usable website address). ' +
      'Your agents can use 9 of them, one per website. Delete the CSV file: its passwords aren’t encrypted.',
  );
});

it('says when everything was already saved, and how to reach agents that missed it', () => {
  assert.match(
    importText({ ...counts, unchanged: 1200, agents: 'offline' }),
    /^All 1,200 passwords were already saved\. Your agents didn’t get them .* then delete it/,
  );
  assert.match(importText({ ...counts, unchanged: 1, agents: { sites: 1 } }), /^This password was already saved\. /);
  assert.match(importText({ ...counts, added: 1, agents: 'unconfirmed' }), /couldn’t confirm your agents got them/);
});

it('says when a file had nothing to import', () => {
  assert.equal(
    importText({ ...counts, skipped: { ...none, password: 2 } }),
    'No passwords imported. 2 skipped (2 with a missing or invalid password).',
  );
});

it('names the size an over-full import would have reached', () => {
  assert.match(importFailure('capacity', 5212), /would make 5,212, so nothing was imported/);
});

it('reports progress, then the result, and counts cancelled and failed imports as finished', async () => {
  const replies: any[] = [
    { imported: { ...counts, added: 1, agents: 'offline' } },
    { imported: null },
    { error: 'locked' },
  ];
  const vm = new PasswordImportViewModel({ personalLogins: async () => replies.shift() });
  const first = vm.run();
  assert.deepEqual([vm.state.busy, vm.state.text], [true, 'Importing passwords…']);
  await vm.run();
  await first;
  assert.equal(replies.length, 2, 'a second press while busy does nothing');
  assert.match(vm.state.text, /^1 added/);
  await vm.run();
  assert.deepEqual([vm.state.text, vm.state.failed], ['', false]);
  await vm.run();
  assert.deepEqual([vm.state.failed, vm.state.finished, vm.state.busy], [true, 3, false]);
});
