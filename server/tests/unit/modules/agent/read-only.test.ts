/** What a read-only run may do: read, move around and change what a page shows, never commit to anything. */
import assert from 'node:assert/strict';
import { beforeEach, it } from 'node:test';
import { ownDataDir } from '../../support/data-dir.ts';

ownDataDir();
const { readTools, refusedRead } = await import('../../../../src/modules/agent/read-only.ts');
const { BROWSER_TOOLS } = await import('../../../../src/modules/agent/tools.ts');
const { noteAnalysis } = await import('../../../../src/modules/agent/changes.ts');
const recorder = await import('../../../../src/modules/agent/recorder.ts');

const BROWSER = 'b-read-only';
/** A public address that needs no DNS answer. */
const SITE = 'https://93.184.216.34';
/** The page's controls; a test clicks them by position. */
const show = (...elements) => {
  const listed = elements.map((e, id) => ({ id, tag: 'button', ...e }));
  noteAnalysis(BROWSER, { facts: { url: `${SITE}/classes` }, elements: listed });
  recorder.setElements(BROWSER, listed);
};
const click = (element_id = 0) => refusedRead(BROWSER, 'click', { element_id });
beforeEach(async () => recorder.startRun(BROWSER, { steps: [], elements: [] }));

it('offers only the tools that read or move around', () => {
  const names = readTools(BROWSER_TOOLS).map((t) => t.function.name);
  assert.ok(names.includes('click') && names.includes('analyze_page'));
  assert.deepEqual(
    names.filter((n) => /type|key|script|upload|select|human|tab|remember|dialog|coord/.test(n)),
    [],
  );
});
it('refuses a tool it did not offer, when the model calls it anyway', async () => {
  for (const name of [
    'read_elements',
    'type',
    'press_key',
    'run_script',
    'request_human',
    'sign_in',
    'remember',
    'click_coordinates',
  ])
    assert.match(await refusedRead(BROWSER, name, {}), /not available/);
});
it('changes the day on a timetable', async () => {
  show({ ariaLabel: 'Monday, 21 December 2026' });
  assert.equal(await click(), undefined);
});
it('refuses every control that books, pays, signs in or sends', async () => {
  for (const text of [
    'Book Now, YIN, 20:00',
    'Buy pass',
    'Join us',
    'Log in',
    'Sign up',
    'Confirm',
    'RSVP',
    'Add to bag',
    "I'm not a robot",
  ]) {
    show({ text });
    assert.match(await click(), /may book/, text);
  }
});
it('refuses form fields, anything inside a form and controls with no label', async () => {
  show({ tag: 'input', text: 'Email' }, { text: 'Next', formName: '' }, {});
  for (const id of [0, 1]) assert.match(await click(id), /forms are not available/);
  assert.match(await click(2), /no label/);
});
it('refuses an element that is not on the page last read', async () => {
  show();
  assert.match(await click(9), /not on the page/);
});
it('follows a link whose words mention booking, since opening a page commits to nothing', async () => {
  show({ tag: 'a', text: 'Book a class', href: `${SITE}/timetable` });
  assert.equal(await click(), undefined);
});
it('refuses a link or address that acts by being opened', async () => {
  show(
    { tag: 'a', text: 'Confirm reservation', href: `${SITE}/r/12` },
    { tag: 'a', text: '10 pack', href: '/?add-to-cart=12' },
  );
  assert.match(await click(0), /may book/);
  assert.match(await click(1), /may book/);
  assert.match(await refusedRead(BROWSER, 'navigate', { url: `${SITE}/?add-to-cart=12` }), /may book/);
});
it('refuses a booking button dressed as a link to its own page', async () => {
  show({ tag: 'a', text: 'Book Now', href: '#' });
  assert.match(await click(), /may book/);
});
it('never opens a private address, clicked or navigated to', async () => {
  show({ tag: 'a', text: 'Admin', href: 'http://10.0.0.5/' });
  assert.match(await click(), /not a public web page/);
  assert.match(await refusedRead(BROWSER, 'navigate', { url: 'http://10.0.0.5/' }), /not a public web page/);
});
it('goes only to an address the page links to, never one the model wrote, even on the same site', async () => {
  show({ tag: 'a', text: 'Prices', href: '/prices' }, { tag: 'a', text: 'Shop', href: 'https://93.184.216.35/' });
  const go = (url) => refusedRead(BROWSER, 'navigate', { url });
  assert.equal(await go(`${SITE}/prices`), undefined);
  assert.equal(await go('https://93.184.216.35/'), undefined);
  assert.match(await go(`${SITE}/c?d=my+private+message`), /not linked/);
  assert.match(await go(undefined), /not linked/);
});
