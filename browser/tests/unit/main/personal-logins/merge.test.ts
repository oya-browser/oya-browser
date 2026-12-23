/** What an export's rows become, and their merge into saved logins. */
import { it } from 'node:test';
import assert from 'node:assert/strict';
import { incomingLogins, merged } from '../../../../src/main/personal-logins/merge.ts';

const row = (url: string, username = 'ada', password = 'pw') => ({ url, username, password });

it('saves http and scheme-less addresses as HTTPS origins, and takes the first of several', () => {
  const urls = ['http://a.test/login?x=1', 'b.test/path', 'https://c.test,https://d.test'];
  const { logins } = incomingLogins(urls.map((url) => row(url)));
  assert.deepEqual(
    logins.map((login) => login.origin),
    ['https://a.test', 'https://b.test', 'https://c.test'],
  );
});

it('counts one reason for each row it cannot use', () => {
  const rows = [
    row('android://app'),
    row(''),
    row('https://a.test', ' '),
    row('https://a.test', 'ada', ''),
    row('no host here'),
  ];
  const { logins, skipped } = incomingLogins(rows);
  assert.deepEqual([logins.length, skipped], [0, { address: 3, username: 1, password: 1 }]);
});

it('keeps a repeated login once, in its first place with its last password', () => {
  const { logins } = incomingLogins([row('a.test', 'one', 'old'), row('a.test', 'two'), row('a.test', 'one', 'new')]);
  assert.deepEqual(
    logins.map((login) => [login.username, login.password]),
    [
      ['one', 'new'],
      ['two', 'pw'],
    ],
  );
});

it('adds, updates and leaves alone, keeping ids and everything the file does not mention', () => {
  const saved = (username: string, password: string) => ({
    id: username,
    origin: 'https://a.test',
    username,
    password,
  });
  const rows = [saved('same', 'pw'), saved('changed', 'old'), saved('elsewhere', 'pw')];
  const { logins } = incomingLogins([row('a.test', 'same'), row('a.test', 'changed'), row('a.test', 'new')]);
  const { rows: next, ...counts } = merged(rows, logins);
  assert.deepEqual(counts, { added: 1, updated: 1, unchanged: 1 });
  assert.deepEqual(next.slice(0, 3), [rows[0], saved('changed', 'pw'), rows[2]]);
  assert.deepEqual(merged(next, logins).rows, next);
});
