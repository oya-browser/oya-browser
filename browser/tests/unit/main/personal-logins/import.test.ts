/** One file, two destinations: the local vault first, then the server, and never for an account that has changed. */
import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { FOCUS_RETURN_MS, MAX_LOGINS } from '../../../../src/main/personal-logins/constants.ts';
import { signedIn } from '../../support/signed-in.ts';

const CSV = 'name,url,username,password\nA,https://a.test/login,ada,pw1\nB,b.test,bo,pw2\nC,android://c,cy,pw3\n';

/** A signed-in window whose file dialog answers with `csv`, or is cancelled, and whose server is a recorded fetch. */
function importing(t: TestContext, csv: string | null = CSV) {
  const f = signedIn(t);
  const file = path.join(f.root, 'export.csv');
  if (csv !== null) writeFileSync(file, csv);
  const hooks = { chosen: () => {} };
  f.scope.electron.dialog.showOpenDialog = async () => {
    hooks.chosen();
    return { canceled: csv === null, filePaths: csv === null ? [] : [file] };
  };
  Object.assign(f.scope.config.values, { serverUrl: 'wss://server.invalid/ws' });
  f.scope.socket = { ready: true, browserId: 'browser' };
  const requests: any[] = [];
  const answer = { reply: async () => Response.json({ imported: 2, skipped: 0 }) };
  t.mock.method(globalThis, 'fetch', async (url: string, init: any) => {
    requests.push({ url, body: JSON.parse(init.body) });
    return answer.reply();
  });
  const saved = async () => (await f.run({ op: 'manage' })).rows;
  return { ...f, hooks, requests, answer, saved, take: () => f.run({ op: 'import' }) };
}

test('an import fills the saved list and sends the same logins on for agents', async (t) => {
  const { take, saved, requests } = importing(t);
  const reply = await take();
  assert.deepEqual(reply.imported, {
    added: 2,
    updated: 0,
    unchanged: 0,
    skipped: { address: 1, username: 0, password: 0 },
    agents: { sites: 2 },
  });
  assert.equal(JSON.stringify(reply).includes('pw1'), false);
  assert.deepEqual(
    (await saved()).map((row) => row.origin),
    ['https://a.test', 'https://b.test'],
  );
  assert.equal(requests[0].url, 'https://server.invalid/api/browsers/browser/credentials/import');
  assert.deepEqual(requests[0].body.entries, [
    { url: 'https://a.test', username: 'ada', password: 'pw1' },
    { url: 'https://b.test', username: 'bo', password: 'pw2' },
  ]);
});

test('importing the same file again adds nothing here, and still sends it, so it is the retry', async (t) => {
  const { take, requests } = importing(t);
  await take();
  const { imported } = await take();
  assert.deepEqual([imported.added, imported.updated, imported.unchanged], [0, 0, 2]);
  assert.equal(requests.length, 2);
});

test('without a server the import is local, and no request is made', async (t) => {
  const { take, saved, requests, scope } = importing(t);
  scope.socket.ready = false;
  assert.equal((await take()).imported.agents, 'offline');
  assert.equal(requests.length, 0);
  assert.equal((await saved()).length, 2);
});

for (const [name, reply] of [
  ['refuses', async () => Response.json({ error: 'no' }, { status: 500 })],
  ['cannot be reached', async () => Promise.reject(new Error('offline'))],
] as const) {
  test(`a server that ${name} leaves the local import in place`, async (t) => {
    const { take, saved, answer } = importing(t);
    answer.reply = reply as any;
    assert.equal((await take()).imported.agents, 'unconfirmed');
    assert.equal((await saved()).length, 2);
  });
}

test('a cancelled dialog changes nothing', async (t) => {
  const { take, saved, requests } = importing(t, null);
  assert.deepEqual(await take(), { imported: null });
  assert.deepEqual([(await saved()).length, requests.length], [0, 0]);
});

for (const [name, change, error] of [
  ['account', (scope) => (scope.config.values.apiKey = randomUUID()), 'stale'],
  ['profile', (scope) => (scope.persona.policyEpoch = Symbol()), 'stale'],
  ['recording', (scope) => (scope.recorder.recording = true), 'unavailable'],
] as const) {
  test(`a changed ${name} behind the file dialog saves and sends nothing`, async (t) => {
    const f = importing(t);
    f.hooks.chosen = () => void change(f.scope);
    assert.equal((await f.take()).error, error);
    assert.equal(f.requests.length, 0);
    assert.equal(
      f.files().some((file) => file.endsWith('.bin')),
      false,
    );
  });
}

/** An export of `count` different accounts. */
const many = (count: number) =>
  'url,username,password\n' + Array.from({ length: count }, (_, i) => `https://a.test,user${i},pw\n`).join('');

test('a whole password manager fits, and one login too many saves and sends nothing', async (t) => {
  const fits = importing(t, many(MAX_LOGINS));
  assert.equal((await fits.take()).imported.added, MAX_LOGINS);
  assert.equal((await fits.saved()).length, MAX_LOGINS);
  t.mock.timers.reset();
  t.mock.restoreAll();
  const over = importing(t, many(MAX_LOGINS + 1));
  assert.deepEqual(await over.take(), { error: 'capacity', total: MAX_LOGINS + 1 });
  assert.equal(over.requests.length, 0);
});

test('a locked keychain is said before a file is asked for', async (t) => {
  const { take, safe, hooks } = importing(t);
  let asked = false;
  hooks.chosen = () => void (asked = true);
  safe.isEncryptionAvailable = () => false;
  assert.equal((await take()).error, 'locked');
  assert.equal(asked, false);
});

test('a file with other columns is named as such', async (t) => {
  assert.equal((await importing(t, 'first,last\nAda,Lovelace\n').take()).error, 'columns');
});

test('the answer waits for the window to have focus back, but not for ever', async (t) => {
  const { take, hooks, window } = importing(t);
  hooks.chosen = () => void (window.isFocused = () => false);
  let answered = false;
  const reply = take().then((value) => ((answered = true), value));
  while (!window.listenerCount('focus')) await new Promise((resolve) => setImmediate(resolve));
  assert.equal(answered, false);
  t.mock.timers.tick(FOCUS_RETURN_MS);
  assert.equal((await reply).imported.added, 2);
  assert.equal(window.listenerCount('focus'), 0);
});
