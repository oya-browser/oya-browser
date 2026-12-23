/** The offer bar's answers: which account it names, a fill that fails, and Not now. */
import assert from 'node:assert/strict';
import { it, type TestContext } from 'node:test';
import { OFFER_SETTLE_MS } from '../../../../../src/shared/personal-logins.ts';
import { offered, SignInViewModel } from '../../../../../src/renderer/features/passwords/sign-in-view-model.ts';

const row = (id: string) => ({ id, origin: 'https://a.test', username: id });
const offer = { token: 'one', origin: 'https://a.test', rows: [row('ada')] };

/** An offer that has been on show a moment, over a main process that gives `reply`. */
function bar(t: TestContext, reply: any = { done: true }) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const sent: any[] = [];
  let tell: (value: any) => void = () => {};
  const vm = new SignInViewModel({
    personalLogins: async (command) => (sent.push(command), reply),
    onSignInOffer: (fn) => ((tell = fn), () => {}),
  });
  tell(offer);
  t.mock.timers.tick(OFFER_SETTLE_MS);
  return { vm, sent, tell };
}

it('names a lone account, or the one just used; otherwise it is a choice', () => {
  const rows = [row('ada'), row('bo')];
  assert.equal(offered(offer)?.id, 'ada');
  assert.equal(offered({ ...offer, rows }), undefined);
  assert.equal(offered({ ...offer, rows, preferred: 'bo' })?.id, 'bo');
});

it('fills once for one press, and says when the form refused', async (t) => {
  const { vm, sent } = bar(t, { error: 'target' });
  const first = vm.fill('ada');
  await vm.fill('ada');
  await first;
  assert.deepEqual(sent, [{ op: 'sign-in', token: 'one', id: 'ada' }]);
  assert.deepEqual([vm.state.failed, vm.state.busy], [true, false]);
});

it('goes at once when dismissed, and a new offer starts clean', async (t) => {
  const { vm, sent, tell } = bar(t, { error: 'target' });
  await vm.fill('ada');
  vm.dismiss();
  assert.equal(vm.state.offer, null);
  assert.deepEqual(sent.at(-1), { op: 'skip', token: 'one' });
  tell({ ...offer, token: 'two' });
  assert.equal(vm.state.failed, false);
});

it('ignores a press as the offer appears: it was meant for the page', async (t) => {
  const { vm, sent, tell } = bar(t);
  tell({ ...offer, token: 'two' });
  await vm.fill('ada');
  assert.deepEqual(sent, []);
  t.mock.timers.tick(OFFER_SETTLE_MS);
  await vm.fill('ada');
  assert.equal(sent[0].token, 'two');
});
