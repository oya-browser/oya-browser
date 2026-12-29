/**
 * Unit tests for named.ts: what a profile name may be, the id a named profile
 * gets, and which stored profile a name means.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { profileName, namedId, onlyNamed } from '../../../../src/modules/personas/named.ts';
import { shape } from '../../../../src/modules/personas/model.ts';
import { MAX_NAME_CHARS } from '../../../../src/modules/personas/constants.ts';
import { Status } from '../../../../src/platform/http-status.ts';

/** A stored profile with this id and name. */
const row = (id: string, name: string) => shape({ id, owner: 'o', name, seed: 1, createdAt: 't' });
/** Matches a refusal by status, code and message. */
const refusal = (status: number, code: string, message: RegExp) => (err: any) =>
  err.status === status && err.code === code && message.test(err.message);
const RULE = /^Profile names are 1-100 characters$/;

describe('profileName', () => {
  it('trims the name it is given', () => {
    assert.equal(profileName('  payer-portal '), 'payer-portal');
  });

  it('refuses an empty, blank or non-text name with one rule', () => {
    for (const name of ['', '   ', undefined, null, 7, {}])
      assert.throws(() => profileName(name), refusal(Status.BAD_REQUEST, 'invalid_request', RULE));
  });

  it('refuses a name over the limit rather than cutting it', () => {
    assert.equal(profileName('a'.repeat(MAX_NAME_CHARS)).length, MAX_NAME_CHARS);
    const tooLong = 'a'.repeat(MAX_NAME_CHARS + 1);
    assert.throws(() => profileName(tooLong), refusal(Status.BAD_REQUEST, 'invalid_request', RULE));
  });

  it('refuses the names start() already gives a meaning, in any case', () => {
    const reserved = /^The profile names default and auto are reserved$/;
    for (const name of ['default', 'Default', 'AUTO', ' auto '])
      assert.throws(() => profileName(name), refusal(Status.BAD_REQUEST, 'invalid_request', reserved));
  });
});

describe('namedId', () => {
  it('is the same for the same owner and name', () => {
    assert.equal(namedId('o', 'payer-portal'), namedId('o', 'payer-portal'));
    assert.match(namedId('o', 'payer-portal'), /^n-[0-9a-f]{32}$/);
  });

  it('differs across owners and across names', () => {
    assert.notEqual(namedId('o', 'a'), namedId('other', 'a'));
    assert.notEqual(namedId('o', 'a'), namedId('o', 'b'));
  });
});

describe('onlyNamed', () => {
  it('finds the one profile with the name, compared exactly after trimming', () => {
    const rows = [row('p1', 'Payer-Portal'), row('p2', ' payer-portal ')];
    assert.equal(onlyNamed(rows, 'payer-portal')?.id, 'p2');
  });

  it('answers nothing when no profile has the name', () => {
    assert.equal(onlyNamed([row('p1', 'other')], 'payer-portal'), undefined);
  });

  it('refuses a name two profiles share, naming every id', () => {
    const rows = [row('p1', 'dup'), row('p2', 'dup'), row('p3', 'dup')];
    const message = /^More than one profile is named dup: p1, p2, p3\. Rename one, or pass its id instead$/;
    assert.throws(() => onlyNamed(rows, 'dup'), refusal(Status.CONFLICT, 'profile_name_conflict', message));
  });
});
