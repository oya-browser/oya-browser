/**
 * Unit tests for src/renderer/hooks/incognito.ts: an incognito window offers
 * none of the commands that record or hand work to an agent.
 */
import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { commandOffered } from '../../../../src/renderer/hooks/incognito.ts';

/** Marks the window the way the first paint does. */
const mark = (incognito: string) =>
  ((globalThis as any).document = { documentElement: { dataset: { incognito, incognitoAvailable: 'true' } } });

describe('commandOffered', () => {
  afterEach(() => void delete (globalThis as any).document);

  it('offers the workflows page in an ordinary window and not in an incognito one', () => {
    mark('false');
    assert.equal(commandOffered('workflows'), true);
    mark('true');
    assert.deepEqual(
      [commandOffered('workflows'), commandOffered('record'), commandOffered('newTab')],
      [false, false, true],
    );
  });
});
