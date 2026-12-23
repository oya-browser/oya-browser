/** Every dispatched isolated node operation must parse independently and reject unknown operations. */
import { it } from 'node:test';
import assert from 'node:assert/strict';
import { targetScript } from '../../../../src/main/workflow/native-target-operations.ts';
it('emits valid isolated functions for each supported action without lexical collisions', () => {
  const target: any = { key: 'owned-document', token: 'owned-node' };
  for (const operation of [
    'point',
    'editable',
    'focused',
    'armPointer',
    'pointerReached',
    'valid',
    'selectable',
    'select',
    'file',
    'upload',
    'fileNames',
    'fillValue',
  ]) {
    assert.doesNotThrow(() => new Function(targetScript(target, operation)));
  }
  assert.throws(() => targetScript(target, 'unknown'), /Unsupported native target operation/);
});
it('admits a target only after trusted movement and removes its listener', () => {
  const listeners = new Map<string, (event: Pick<MouseEvent, 'isTrusted'>) => void>();
  const node = {
    isConnected: true,
    addEventListener: (type: string, listener: (event: Pick<MouseEvent, 'isTrusted'>) => void) =>
      listeners.set(type, listener),
    removeEventListener: (type: string) => listeners.delete(type),
  };
  const target: any = { key: 'owned-document', token: 'owned-node' };
  const world = { 'owned-document': { node, token: target.token } };
  const execute = (operation: string) => new Function('globalThis', `return ${targetScript(target, operation)}`)(world);
  execute('armPointer');
  listeners.get('mousemove')!({ isTrusted: false });
  assert.equal(execute('pointerReached'), false);
  listeners.get('mousemove')!({ isTrusted: true });
  assert.equal(execute('pointerReached'), true);
  assert.equal(listeners.size, 0);
});

/** A page element with boxes on the page, and maybe a control of its own. */
function element(rects: any[], more = {}): any {
  const boxes = rects.map(([left, top, width, height]) => ({ left, top, width, height }));
  const self: any = { isConnected: true, children: [], getClientRects: () => boxes };
  self.getBoundingClientRect = () => boxes[0];
  self.contains = (other: any) => other === self || self.children.some((c: any) => c.contains(other));
  self.querySelectorAll = () => self.children;
  self.closest = () => null;
  self.matches = (selector: string) => selector === ':disabled' && !!self.disabled;
  return Object.assign(self, more);
}
/** Runs `operation` on `node`, with `hit` answering what is at a point. */
function run(node: any, operation: string, { hit = (_x: number, _y: number): any => node, active = node } = {}) {
  node.getRootNode = () => ({ elementFromPoint: hit });
  const world: any = { key: { node, token: 'token' } };
  const code = targetScript({ key: 'key', token: 'token' } as any, operation);
  return { answer: new Function('globalThis', 'document', `return ${code}`)(world, { activeElement: active }), world };
}

it('presses a search result on its heading when the middle of the link is empty', () => {
  const heading = element([[0, 0, 300, 20]]);
  const link = element([[0, 0, 300, 100]], { children: [heading] });
  heading.closest = () => link;
  const { answer } = run(link, 'point', { hit: (_x, y) => (y < 20 ? heading : {}) });
  assert.deepEqual(answer, { x: 150, y: 10 });
});

it('leaves a card’s own button alone while the card has another spot', () => {
  const remove = element([[40, 40, 20, 20]]);
  const title = element([[0, 0, 100, 10]]);
  const card = element([[0, 0, 100, 100]], { children: [remove, title] });
  remove.closest = () => remove;
  const { answer } = run(card, 'point', { hit: (_x, y) => (y > 30 ? remove : title) });
  assert.deepEqual(answer, { x: 50, y: 5 });
});

it('answers a reason as data, because stock Electron drops a thrown one', () => {
  const field = element([[0, 0, 10, 10]]);
  assert.deepEqual(run(field, 'point', { hit: () => null }).answer, {
    failed: 'something on the page covers its target.',
  });
  field.disabled = true;
  assert.deepEqual(run(field, 'point').answer, { failed: 'its target is disabled.' });
});

/** A named text field. */
const field = (name: string, isConnected = true): any =>
  element([[0, 0, 10, 10]], {
    ...{ tagName: 'INPUT', type: 'text', isConnected },
    getAttribute: (key: string) => (key === 'name' ? name : null),
  });

it('goes on typing in the field a page drew in place of the old one, and in no other', () => {
  const next = field('email');
  const taken = run(field('email', false), 'focused', { active: next });
  assert.equal(taken.answer, true);
  assert.equal(taken.world.key.node, next);
  const lost = { failed: 'its target lost focus.' };
  assert.deepEqual(run(field('email', false), 'focused', { active: field('password') }).answer, lost);
  assert.deepEqual(run(field('', false), 'focused', { active: field('') }).answer, lost);
  assert.deepEqual(run(field('email'), 'focused', { active: field('email') }).answer, lost);
});
