/** Unit tests for src/main/tabs/bot-check.ts: whole-page checks are recognized, ordinary pages never are. */
import { it } from 'node:test';
import assert from 'node:assert/strict';
import { botCheck } from '../../../../src/main/tabs/bot-check.ts';

/** The host asking, for a page at `url` titled `title`. */
const at = (url: string, title = 'Shop') => botCheck({ getURL: () => url, getTitle: () => title });

it('recognizes the check pages met on real sites', () => {
  assert.equal(at('https://www.google.com/sorry/index?continue=https://www.google.com/search'), 'www.google.com');
  assert.equal(at('https://www.google.co.uk/sorry/index'), 'www.google.co.uk');
  assert.equal(at('https://www.amazon.com/checkpoint/continue?token=x'), 'www.amazon.com');
  assert.equal(at('https://www.amazon.de/errors/validateCaptcha'), 'www.amazon.de');
  assert.equal(at('https://shop.test/cart', 'Just a moment...'), 'shop.test');
});

it('sees nothing in a tab whose page is gone', () => {
  assert.equal(botCheck(undefined), undefined);
  const gone = { isDestroyed: () => true, getURL: () => 'https://www.google.com/sorry/index', getTitle: () => '' };
  assert.equal(botCheck(gone), undefined);
});

it('takes a page that mentions or looks like a check for the ordinary page it is', () => {
  assert.equal(at('https://shop.test/sorry/index', 'Sorry, sold out'), undefined);
  assert.equal(at('https://www.google.com/search?q=/sorry/', 'captcha - Google Search'), undefined);
  assert.equal(at('https://google.evil.test/sorry/index'), undefined);
  assert.equal(at('https://notamazon.com/checkpoint/x'), undefined);
  assert.equal(at('about:blank', 'Just a moment...'), undefined);
});
