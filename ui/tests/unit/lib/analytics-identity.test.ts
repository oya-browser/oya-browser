/**
 * Runs lib/analytics against the real PostHog library, with the network faked:
 * the visitor count depends on when that library changes a visitor's id.
 */
import { it, expect, vi } from 'vitest';
import posthog from 'posthog-js';
import { identify, init, reset } from '@/lib/analytics';

it('keeps a signed-out visitor on one id, and gives a new one after a sign-out', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('{}')),
  );
  await init({ key: 'phc_test', host: 'https://ph.example.test' });
  const visitor = posthog.get_distinct_id();
  reset();
  expect(posthog.get_distinct_id()).toBe(visitor);
  identify('u-1');
  expect(posthog.get_distinct_id()).toBe('u-1');
  reset();
  expect(['u-1', visitor]).not.toContain(posthog.get_distinct_id());
});
