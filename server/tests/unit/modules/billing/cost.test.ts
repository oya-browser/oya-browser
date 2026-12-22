/**
 * Unit tests for what a hosted model call cost.
 */
import { describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { llmCost, priced } from '../../../../src/modules/billing/cost.ts';

describe('llmCost', () => {
  it('prices a known model’s input and output tokens', () => {
    assert.equal(llmCost('gpt-4o-mini', { prompt_tokens: 1000, completion_tokens: 100 }), 210);
  });

  it('reads an OpenRouter-style name as the bare model', () => {
    assert.equal(llmCost('openai/gpt-4o-mini', { prompt_tokens: 1000 }), 150);
  });

  it('prices a model it does not know at the dearest, never free', () => {
    assert.equal(llmCost('gpt-9', { prompt_tokens: 1000, completion_tokens: 100 }), 3500);
  });

  it('charges for the thinking Gemini reports only in the total', () => {
    const used = { prompt_tokens: 37, completion_tokens: 6, total_tokens: 332 };
    assert.equal(llmCost('gpt-4o', used), Math.ceil(37 * 2.5 + 295 * 10));
  });

  it('moves Gemini 3.8 Flash to its list price when 2027 starts', () => {
    const used = { prompt_tokens: 1000, completion_tokens: 100 };
    mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-31T23:59:59Z') });
    assert.equal(llmCost('gemini-3.8-flash', used), 1125);
    mock.timers.tick(1000);
    assert.equal(llmCost('gemini-3.8-flash', used), 2250);
    mock.timers.reset();
  });

  it('prices the model production is deployed with, or every run on it is refused', () => {
    for (const file of ['deploy-prod.yaml', 'redeploy-prod.yaml']) {
      const workflow = new URL(`../../../../../.github/workflows/${file}`, import.meta.url);
      const model = /CHAT_MODEL: (\S+)/.exec(readFileSync(workflow, 'utf8'))?.[1];
      assert.ok(model && priced(model), `${file}: ${model} has no price in MODEL_PRICES`);
    }
  });

  it('costs nothing when no tokens were reported', () => {
    assert.equal(llmCost('gpt-4o-mini', undefined), 0);
  });
});
