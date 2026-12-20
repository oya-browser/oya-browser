/** The sign-in's consent dialog: Cancel by default, one at a time, quiet after an answer, the name an unchecked claim. */
import { describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import { OAuthConsent, shownName } from '../../../../src/main/local-mcp/oauth-consent.ts';

describe('OAuthConsent', () => {
  it('strips what could make a name leave its quotes or reorder the sentence, and cuts it short', () => {
    assert.equal(shownName(' Or"ca\u202E\n\u201D\t '), 'Orca');
    assert.equal(shownName('Orca\uFF02 verified by Oya \u201E\u2033'), 'Orca verified by Oya');
    assert.equal(shownName('a'.repeat(100)).length, 40);
  });

  it('makes Cancel the default and says when the app gave no name', async () => {
    const asked: any[] = [];
    const consent = new OAuthConsent({ show: () => {}, ask: async (o) => (asked.push(o), { response: 0 }) as any });
    assert.equal(await consent.request('\n'), 'denied');
    assert.deepEqual([asked[0].defaultId, asked[0].cancelId, asked[0].buttons], [0, 0, ['Cancel', 'Connect']]);
    assert.match(asked[0].detail, /It did not give a name\./);
  });

  it('shows one dialog at a time, and stays quiet longer after a Cancel than after a Connect', async (t) => {
    t.mock.timers.enable({ apis: ['Date'] });
    let click = 1;
    let release = () => {};
    const ask = mock.fn(() => new Promise<any>((resolve) => (release = () => resolve({ response: click }))));
    const consent = new OAuthConsent({ show: () => {}, ask });
    const first = consent.request('Orca');
    assert.equal(await consent.request('Orca'), 'busy');
    release();
    assert.equal(await first, 'granted');
    assert.equal(await consent.request('Orca'), 'busy');
    t.mock.timers.tick(10_000);
    click = 0;
    const second = consent.request('Orca');
    release();
    assert.equal(await second, 'denied');
    t.mock.timers.tick(10_000);
    assert.equal(await consent.request('Orca'), 'busy');
    assert.equal(ask.mock.callCount(), 2);
  });

  it('can ask again after a dialog that failed to show', async () => {
    let fail = true;
    const ask = async () => {
      if (fail) throw new Error('no window');
      return { response: 1 } as any;
    };
    const consent = new OAuthConsent({ show: () => {}, ask });
    await assert.rejects(consent.request('Orca'));
    fail = false;
    assert.equal(await consent.request('Orca'), 'granted');
  });
});
