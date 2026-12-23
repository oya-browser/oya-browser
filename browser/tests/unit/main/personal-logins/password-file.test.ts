/**
 * Unit tests for password export import: CSV rows as RFC 4180 reads them, and
 * the logins taken from each exporter's header (Passwords app, Chrome, Firefox,
 * Bitwarden), with a file that is not a passwords export refused.
 */
import { it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, truncate, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MAX_PASSWORD_CSV_BYTES } from '../../../../src/main/personal-logins/constants.ts';
import { csvRows, passwordRows, readPasswordFile } from '../../../../src/main/personal-logins/password-file.ts';

it('reads quoted fields holding commas, doubled quotes and line breaks', () => {
  const text = '﻿a,b\r\n"x, y","say ""hi""\nthere"\n';
  assert.deepEqual(csvRows(text), [
    ['a', 'b'],
    ['x, y', 'say "hi"\nthere'],
  ]);
});

it('keeps an empty field and a last row with no line break', () => {
  assert.deepEqual(csvRows('a,,c\n1,2,'), [
    ['a', '', 'c'],
    ['1', '2', ''],
  ]);
});

it("takes logins from the Passwords app's export", () => {
  const text = 'Title,URL,Username,Password,Notes,OTPAuth\nA,https://a.com/,ada,pw1,,\n';
  assert.deepEqual(passwordRows(text), [{ url: 'https://a.com/', username: 'ada', password: 'pw1' }]);
});

it('takes logins from Chrome, Firefox and Bitwarden exports by their own column names', () => {
  const chrome = 'name,url,username,password,note\nb,https://b.com,bo,pw2,\n';
  const firefox = '"url","username","password","httpRealm"\n"https://c.com","cy","pw3",""\n';
  const bitwarden = 'folder,name,login_uri,login_username,login_password\n,d,https://d.com,di,pw4\n';
  assert.deepEqual(
    [chrome, firefox, bitwarden].map((text) => passwordRows(text)[0].username),
    ['bo', 'cy', 'di'],
  );
});

it('keeps a row with no password, so the import can say it was left out', () => {
  assert.equal(passwordRows('url,username,password\nhttps://e.com,note-only,\n')[0].password, '');
});

it('refuses a file with no website and password columns', () => {
  assert.throws(() => passwordRows('first,last\nAda,Lovelace\n'), /^Error: columns$/);
});

it('says a missing file is unreadable, without its path', async () => {
  await assert.rejects(readPasswordFile('/no/such/passwords.csv'), (error: Error) => error.message === 'unreadable');
});

it('takes the email where an export leaves the username empty, and the username where it has both', () => {
  const rows = passwordRows('url,email,username,password\na.test,ada@a.test,,pw\nb.test,bo@b.test,bo,pw\n');
  assert.deepEqual(
    rows.map((row) => row.username),
    ['ada@a.test', 'bo'],
  );
});

it('refuses a file that is not UTF-8 rather than saving a damaged password', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'oya-export-'));
  t.after(() => rm(dir, { recursive: true }));
  const file = join(dir, 'latin1.csv');
  await writeFile(file, Buffer.from('url,username,password\nhttps://a.test,ada,contrase\u00f1a\n', 'latin1'));
  await assert.rejects(readPasswordFile(file), (error: Error) => error.message === 'unreadable');
});

it('refuses a file too big to be an export', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'oya-export-'));
  t.after(() => rm(dir, { recursive: true }));
  const file = join(dir, 'big.csv');
  await writeFile(file, 'url,username,password\n');
  await truncate(file, MAX_PASSWORD_CSV_BYTES + 1);
  await assert.rejects(readPasswordFile(file), (error: Error) => error.message === 'too-large');
});
