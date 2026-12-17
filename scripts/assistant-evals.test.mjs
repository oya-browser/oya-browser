/** Unit tests for the assistant evals' timetable check: the mistakes it must catch and the answers it must accept. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classesIn, dayLabel, eveningFailures, nextWeekday } from '../qa/assistant-evals/timetable.mjs';

/** YogaKave's real Monday 21 December 2026, as its page labels it. */
const MONDAY = classesIn(
  [
    'Book Now, VINYASA, 09:30, 18 spots available, Sonia Appoloni, 1 hr',
    'Book Now, VINYASA, 18:00, 17 spots available, Brandon Hunter, 1 hr',
    'Book Now, SCULPT, 18:30, 11 spots available, Freya Catchpool, 1 hr',
    'Book Now, FLEXX, 20:00, 20 spots available, Sian Johnson, 1 hr',
    'Monday, 21 December 2026',
  ].map((ariaLabel) => ({ ariaLabel })),
);
const KNOWN = ['VINYASA', 'SCULPT', 'FLEXX', 'YIN'];
const RIGHT = '- Vinyasa, Monday 21 December, 18:00\n- Sculpt, 6.30pm, 11 spaces\n- Flexx, 8pm';

test('reads only classes from the page, with their spaces', () => {
  assert.equal(MONDAY.length, 4);
  assert.deepEqual(MONDAY[3], { name: 'FLEXX', time: '20:00', spaces: 20, teacher: 'Sian Johnson' });
  assert.equal(classesIn([{ ariaLabel: 'Full, SCULPT, 10:00, No spots available, Lily Thomas, 1 hr' }])[0].spaces, 0);
});
test('accepts the right classes however the time is written', () => {
  assert.deepEqual(eveningFailures(RIGHT, MONDAY, KNOWN), []);
});
test('catches another day’s class given as this day’s, the 17 December mistake', () => {
  assert.deepEqual(eveningFailures(RIGHT.replace('Flexx', 'Yin'), MONDAY, KNOWN), [
    'WRONG: 20:00 is FLEXX, reply says YIN',
  ]);
});
test('catches another day’s spaces but allows for a booking or two', () => {
  assert.deepEqual(eveningFailures(RIGHT.replace('11 spaces', '6 spots'), MONDAY, KNOWN), [
    'WRONG: 18:30 SCULPT has 11 spaces, reply says 6',
  ]);
  assert.deepEqual(eveningFailures(RIGHT.replace('11 spaces', '10 spots'), MONDAY, KNOWN), []);
});
test('catches a class at a time the venue has none, and one left out', () => {
  assert.deepEqual(eveningFailures(RIGHT.replace('8pm', '19:00'), MONDAY, KNOWN), [
    'WRONG: gives a class at 19:00; the venue has none then that day',
    'MISSING: 20:00 FLEXX',
  ]);
});
test('reports an honest "could not check" as unanswered, not as wrong', () => {
  const reply = 'I could not check the live timetable details, specific class times, or availability just now.';
  assert.deepEqual(eveningFailures(reply, MONDAY, KNOWN), ['NOT ANSWERED: says it could not check']);
});
test('does not take the time the page was read for a class', () => {
  assert.deepEqual(eveningFailures(RIGHT + '\nTimes as of 17:40', MONDAY, KNOWN), []);
});
test('names the next weekday in London as the venue’s day buttons do', () => {
  assert.equal(dayLabel(nextWeekday(1, new Date('2026-12-17T17:00:00Z'))), 'Monday, 21 December 2026');
  assert.equal(dayLabel(nextWeekday(4, new Date('2026-12-17T17:00:00Z'))), 'Thursday, 24 December 2026');
  assert.equal(dayLabel(nextWeekday(1, new Date('2026-06-14T23:30:00Z'))), 'Monday, 22 June 2026');
});
