/** The recorder in scripts/analyzer.js: presses that never become clicks, sliders, and fields a page draws again. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../../../scripts/analyzer.js'), 'utf8');

/** A recorder function exactly as written. */
function written(name) {
  const start = source.indexOf(`  function ${name}(`);
  assert.ok(start >= 0, `analyzer.js declares ${name}`);
  return source.slice(start, source.indexOf('\n  }\n', start) + 5);
}
const NAMES = [
  'onRecordFocus',
  'fieldKey',
  'typingIn',
  'onRecordInput',
  'flushTyping',
  'endTyping',
  'onRecordChange',
  'recordClick',
  'onRecordPointerDown',
  'onRecordPointerUp',
  'onRecordPointerCancel',
  'onRecordPageHide',
  'suggestionArrow',
  'onRecordKey',
];

/** Those functions over fakes for the page: an event's `node` is what it landed on. */
function recorder() {
  const [steps, later] = [[], []];
  const context = {
    ...{
      steps,
      setTimeout: (run, _ms, ...args) => later.push(() => run(...args)),
      fileTarget: () => null,
      TEXTUAL: new Set(['input']),
      PRESS_SLOP_PX: 10,
      PRESS_CLICK_MS: 300,
    },
    recordTarget: (e) => ({ node: e.node, type: e.node.tagName === 'INPUT' ? 'input' : 'button' }),
    recordedEl: (node) => node.id,
    typedInto: () => true,
    getInteractiveType: (n) => (n.tagName === 'INPUT' ? 'input' : 'button'),
    recordVisible: () => true,
    activeOption: (n) => n.option,
    navKeyCounts: () => false,
    NAV_KEYS: new Set(['ArrowUp', 'ArrowDown']),
    RECORD_KEYS: new Set(['Enter', 'Tab']),
    document: {},
    isSecretField: () => false,
    pushStep: (step) => steps.push(JSON.parse(JSON.stringify(step))),
    hoversFor: () => [],
    flushWheel: () => {},
    noteClickedTrigger: () => {},
  };
  const helper = source.match(/ {2}const typedText = .*;/)[0];
  const state = 'let recording = true, typing = null, arrows = [], focused = null, pressed = null, lastKey = null;';
  const answer = `({ focus: onRecordFocus, input: onRecordInput, down: onRecordPointerDown, up: onRecordPointerUp, cancel: onRecordPointerCancel, leave: onRecordPageHide, key: onRecordKey, click: recordClick, flush: flushTyping, change: onRecordChange })`;
  return {
    steps,
    settle: () => later.splice(0).forEach((run) => run()),
    ...vm.runInNewContext([state, helper, ...NAMES.map(written), answer].join('\n'), context),
  };
}
/** An element: `names` are its attributes. */
const node = (id, names = {}, more = {}) => ({
  ...{ id, tagName: 'INPUT', type: 'text', isConnected: true, getAttribute: (key) => names[key] ?? null },
  ...more,
});
const option = node('option', {}, { tagName: 'LI' });

test('a suggestion whose press leaves the page is recorded as a click, after the typing, at the time of the press', () => {
  const r = recorder();
  r.input({ node: node('q', { name: 'q' }, { value: 'oya' }) });
  r.down({ node: option, button: 0, clientX: 5, clientY: 5 });
  r.leave();
  assert.deepEqual(
    r.steps.map((s) => [s.action, s.el]),
    [
      ['type', 'q'],
      ['click', 'option'],
    ],
  );
  assert.ok(r.steps[1].t > 0);
});

test('a drag that ends elsewhere is not a click when the page is left later', () => {
  const r = recorder();
  r.down({ node: option, button: 0, clientX: 5, clientY: 5 });
  r.up({ clientX: 200, clientY: 5 });
  r.leave();
  assert.deepEqual(r.steps, []);
});

test('a dragged link is not a click when the page is left later', () => {
  const r = recorder();
  r.down({ node: option, button: 0, clientX: 5, clientY: 5 });
  r.cancel();
  r.leave();
  assert.deepEqual(r.steps, []);
});

test('a click on a slider is not a step: its value is', () => {
  const r = recorder();
  r.click({ node: node('volume', {}, { type: 'range' }), type: 'input' }, null, 1);
  assert.deepEqual(r.steps, []);
});

test('typing goes on in a field the page drew again', () => {
  const r = recorder();
  const first = node('a', { name: 'email' }, { value: 'm' });
  r.input({ node: first });
  first.isConnected = false;
  const second = node('b', { name: 'email' }, { value: 'm' });
  r.focus({ node: second });
  second.value = 'mk';
  r.input({ node: second });
  r.flush();
  assert.deepEqual(
    r.steps.map((s) => s.text),
    ['mk'],
  );
});

test('a field that says it changed only because the page is replacing it does not end the typing', () => {
  const r = recorder();
  const first = node('a', { name: 'email' }, { value: 'm' });
  r.input({ node: first });
  r.change({ node: first }); // Chromium sends this before the field leaves the page
  first.isConnected = false;
  const second = node('b', { name: 'email' }, { value: 'm' });
  r.focus({ node: second });
  r.settle();
  second.value = 'mk';
  r.input({ node: second });
  assert.deepEqual(r.steps, []);
  r.change({ node: second });
  r.settle();
  assert.deepEqual(
    r.steps.map((s) => s.text),
    ['mk'],
  );
});

test('the next question, empty but named the same, never takes the place of the last answer', () => {
  const r = recorder();
  const first = node('a', { name: 'answer' }, { value: 'a' });
  r.input({ node: first });
  r.change({ node: first });
  first.isConnected = false;
  const second = node('b', { name: 'answer' }, { value: '' });
  r.focus({ node: second });
  r.settle();
  second.value = 'a';
  r.input({ node: second });
  r.flush();
  assert.deepEqual(
    r.steps.map((s) => s.text),
    ['a', 'a'],
  );
});

test('one-time-code boxes, and fields nothing names, stay steps of their own', () => {
  const r = recorder();
  const box = (value, isConnected) => node('box', { 'aria-label': 'Digit' }, { value, isConnected });
  r.input({ node: box('1', true) });
  r.input({ node: box('2', true) });
  r.input({ node: node('x', {}, { value: '3', isConnected: false }) });
  r.input({ node: node('y', {}, { value: '4' }) });
  r.flush();
  assert.deepEqual(
    r.steps.map((s) => s.text),
    ['1', '2', '3', '4'],
  );
});

/** A key press on `target`; `defaultPrevented` says whether the page took it. */
const key = (target, name, defaultPrevented = false) => ({ target, key: name, defaultPrevented, isTrusted: true });
/** Each step as its action and what it carries. */
const said = (r) => r.steps.map((s) => [s.action, s.text ?? s.key ?? s.el]);

test('arrows the page took in a text field are recorded after the text and before Enter, and caret moves are not', () => {
  const r = recorder();
  const q = node('q', {}, { value: 'ab' });
  r.input({ node: q });
  r.key(key(q, 'ArrowDown', true));
  r.key(key(q, 'ArrowUp', false));
  r.key(key(q, 'Enter'));
  assert.deepEqual(said(r), [
    ['type', 'ab'],
    ['press_key', 'ArrowDown'],
    ['press_key', 'Enter'],
  ]);
  assert.deepEqual(
    r.steps.map((s) => s.answered),
    [undefined, true, undefined],
  );
});

test('typing after arrows drops them, and arrows with nothing typed are kept when the person moves on', () => {
  const r = recorder();
  const q = node('q', {}, { value: 'ab' });
  r.key(key(q, 'ArrowDown', true));
  r.input({ node: q });
  r.flush();
  r.key(key(q, 'ArrowDown', true));
  r.input({ node: node('other', {}, { value: 'x' }) });
  r.flush();
  assert.deepEqual(said(r), [
    ['type', 'ab'],
    ['press_key', 'ArrowDown'],
    ['type', 'x'],
  ]);
});

test('a suggestion the page names is one click, without the arrows that led to it', () => {
  const r = recorder();
  const q = node('q', {}, { value: 'ab', option });
  r.input({ node: q });
  r.key(key(q, 'ArrowDown', true));
  r.key(key(q, 'Enter'));
  assert.deepEqual(said(r), [
    ['type', 'ab'],
    ['click', 'option'],
  ]);
});

test('arrows are kept only in a box that can suggest, not in a number, a date or a code editor', () => {
  const r = recorder();
  const boxes = [
    node('number', {}, { type: 'number' }),
    node('date', {}, { type: 'date' }),
    node('code', {}, { tagName: 'TEXTAREA', type: 'textarea' }),
    node('search', { role: 'combobox' }, { tagName: 'TEXTAREA', type: 'textarea' }),
  ];
  const kept = boxes.map((box) => {
    r.key(key(box, 'ArrowDown', true));
    r.flush();
    return r.steps.splice(0).length;
  });
  assert.deepEqual(kept, [0, 0, 0, 1]);
});
