/** Unit tests for the composition root's wiring that no module's own tests can see. */
import { it, mock } from 'node:test';
import assert from 'node:assert/strict';
import { ownDataDir } from '../support/data-dir.ts';

ownDataDir('oya-container-');
const { container } = await import('../../../src/app/container.ts');
const { browserLimit } = await import('../../../src/platform/limits.ts');

it('raises a project’s browser limit to what billing says its owner’s plan runs', async () => {
  const read = mock.method(container.billing.entitlements, 'planConcurrency', async () => 25);
  assert.equal(await browserLimit('container-key'), 25);
  assert.deepEqual(read.mock.calls[0].arguments, ['container-key']);
});
