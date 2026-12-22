/**
 * Unit tests for the model settings Ask reads and saves: on Oya's free model the
 * app is told how many minutes a day, and a save needs the person's own key.
 */
import { it } from 'node:test';
import assert from 'node:assert/strict';
import { modelUpdate, statusOf } from '../../../../src/main/connection/model-config.ts';

/** A server offering OpenAI, with a key in effect. */
const config = (extra = {}) => ({
  llm_provider: 'openai',
  llm_catalog: [{ id: 'openai', label: 'OpenAI', base: 'https://api.openai.com/v1', model: 'gpt-4o-mini' }],
  effective: { hasLlmKey: true, model: 'gpt-4o-mini', baseUrl: 'https://api.openai.com/v1' },
  ...extra,
});

/** A save of the same provider and model, with `key` typed. */
const save = (extra: object, key: string) =>
  modelUpdate(config(extra), { provider: 'openai', model: 'gpt-4o-mini', key });

it('tells Ask the free minutes a day on Oya’s model, and 0 for anything that is not a count', () => {
  assert.equal(statusOf(config({ free_daily_minutes: 30 })).freeMinutes, 30);
  for (const sent of [undefined, 0, -5, 'many', null]) {
    assert.equal(statusOf(config({ free_daily_minutes: sent })).freeMinutes, 0);
  }
});

it('refuses a save with no key on Oya’s free model, where the key in effect is not the person’s', () => {
  assert.deepEqual(save({ free_daily_minutes: 30 }, ''), {
    error: "The free minutes run on Oya's model. Paste your own key to choose another.",
  });
  assert.equal(save({ free_daily_minutes: 30 }, ' sk-made-up ').openai_api_key, 'sk-made-up');
});

it('still saves a model change without a key where the key in effect is the project’s or the server’s own', () => {
  const saved = save({}, '');
  assert.equal(saved.error, undefined);
  assert.equal(saved.openai_api_key, undefined);
});
