/** Which saved addresses fit a page: its own and its www. twin, never a neighbour on the same domain. */
import { it } from 'node:test';
import assert from 'node:assert/strict';
import { relatedLogins, relatedOrigins } from '../../../../src/main/personal-logins/match.ts';

/** Whether a login saved for `saved` is offered on `page`. */
const fits = (page: string, saved: string) => relatedOrigins(page).includes(saved);

it('offers a login with and without www., both ways', () => {
  assert.ok(fits('https://www.example.com', 'https://example.com'));
  assert.ok(fits('https://example.com', 'https://www.example.com'));
});

it('never offers a login on a lookalike or another subdomain, sign-in hosts on a shared domain included', () => {
  const others = [
    'example.com.evil.test',
    'evil-example.com',
    'foo.example.com',
    'login.example.com',
    'accounts.example.com',
  ];
  for (const host of others) assert.equal(fits(`https://${host}`, 'https://example.com'), false, host);
});

it('keeps ports, addresses and bare suffixes to themselves', () => {
  assert.deepEqual(relatedOrigins('https://www.example.com:8443'), ['https://www.example.com:8443']);
  assert.deepEqual(relatedOrigins('https://127.0.0.1'), ['https://127.0.0.1']);
  assert.equal(fits('https://www.com', 'https://com'), false);
});

it('puts logins for the exact address first', () => {
  const rows = [
    { origin: 'https://example.com' },
    { origin: 'https://other.test' },
    { origin: 'https://www.example.com' },
  ];
  assert.deepEqual(relatedLogins(rows, 'https://www.example.com'), [rows[2], rows[0]]);
});
