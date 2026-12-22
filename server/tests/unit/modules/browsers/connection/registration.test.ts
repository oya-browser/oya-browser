/** Managed public lookups must claim the exact cookie-free identity in their durable enrollment. */
import { it } from 'node:test';
import assert from 'node:assert/strict';
import { ownDataDir } from '../../../support/data-dir.ts';
ownDataDir();
const { control, hash } = await import('../../../../../src/modules/control/service.ts');
const { adopt, checkEnrolment } = await import('../../../../../src/modules/browsers/connection/registration.ts');
const { container } = await import('../../../../../src/app/container.ts');
const { publicPersonaId } = await import('../../../../../src/modules/personas/index.ts');
it('rejects missing and substituted identities before a public browser can use the project default', async () => {
  const id = 'public-test-session';
  const persona = publicPersonaId(id);
  await control().store.transact((tx) =>
    tx.put('session', id, { id, state: 'starting', persona, enrollmentHash: hash('test-enroll') }),
  );
  await assert.rejects(checkEnrolment(id, 'test-enroll'), /mismatch/);
  await assert.rejects(checkEnrolment(id, 'test-enroll', publicPersonaId('other')), /mismatch/);
  await assert.rejects(checkEnrolment(id, 'wrong', persona), /token required/);
  assert.equal(await checkEnrolment(id, 'test-enroll', persona), true);
});

/** Adopts a desktop browser of `apiKey`'s. */
const register = (apiKey: string, browserId: string) =>
  adopt(
    { apiKey, authToken: apiKey, browserId, ws: null, persona: { id: browserId, maxConcurrent: 1 } },
    'oya-desktop',
  );

/** Reads the owner's plan limit with `read` from now on. */
const plan = (t, read: () => Promise<number>) => t.mock.method(container.billing.entitlements, 'planConcurrency', read);

it('allows five registered browsers and refuses the sixth across profiles', async () => {
  for (let i = 0; i < 5; i++) await register('registration-limit', 'desktop-' + i);
  await assert.rejects(register('registration-limit', 'desktop-overflow'), { status: 429, code: 'quota_exceeded' });
});

it('registers a paid project’s sixth browser, and refuses it once the plan has ended', async (t) => {
  plan(t, async () => 25);
  for (let i = 0; i < 6; i++) await register('registration-paid', 'paid-' + i);
  plan(t, async () => 0);
  await assert.rejects(register('registration-paid', 'paid-late'), { status: 429, code: 'quota_exceeded' });
});

it('while its plan cannot be read, lets a project connect what the largest plan allows and no more', async (t) => {
  t.mock.method(console, 'warn', () => {});
  plan(t, async () => Promise.reject(new Error('storage down')));
  for (let i = 0; i < 250; i++) await register('registration-unread', 'unread-' + i);
  await assert.rejects(register('registration-unread', 'unread-late'), { status: 429, code: 'quota_exceeded' });
});
