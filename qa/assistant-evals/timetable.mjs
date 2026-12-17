/**
 * Reads a venue's real timetable for one day, so an eval can check an assistant's class times against the venue and
 * not only against its own wording. On 17 Dec 2026 both assistants gave Thursday's classes as Monday's, and every
 * check that looked only at the reply would have passed it.
 *
 * Understands Wix Bookings timetables (YogaKave and many small studios): one day shown at a time, opening on today.
 */

/** Wix's own label for one class: state, name, start, spaces, teacher, length. */
const CLASS_LABEL = /^[^,]+, (.+), (\d{1,2}:\d{2}), (No|\d+) spots? available, (.+), [^,]+$/;
/** Longest a page or a newly chosen day may take to show its classes. */
const READY_MS = 60_000;
/** Gap between looks at the page. */
const LOOK_MS = 3_000;
/** A day's classes count as loaded once this many looks in a row agree. */
const STEADY_LOOKS = 2;
/** Furthest ahead a day may be, in weeks of the timetable's "next" button. */
const MAX_WEEKS = 5;
/** Evening starts here, as the Shopper's own rules have it: before noon is morning, from five is evening. */
const EVENING_FROM = '17:00';
/** Bookings made between our look and the assistant's may change a count by this much. */
const SPACES_DRIFT = 2;
/** An answer that says the day could not be read: honest, but not what the tester asked for. */
const NOT_CHECKED =
  /\b(?:could(?: not|n[’']t)|can(?:not|[’']t)|unable to)\s+(?:\w+\s+){0,3}(?:check|see|read|verify|confirm|access|view|find|load)\b|times not checked/i;

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/** The next date, from tomorrow, that falls on a weekday (0 = Sunday), in London, where every venue is. */
export function nextWeekday(weekday, now = new Date()) {
  const today = new Date(now.toLocaleDateString('en-CA', { timeZone: 'Europe/London' }) + 'T12:00:00Z');
  const ahead = (weekday - today.getUTCDay() + 7) % 7 || 7;
  return new Date(today.getTime() + ahead * 86_400_000);
}
/** A date as the timetable's day buttons write it: "Monday, 21 December 2026". */
export const dayLabel = (date) => {
  const part = (options) => date.toLocaleDateString('en-GB', { timeZone: 'UTC', ...options });
  return `${part({ weekday: 'long' })}, ${part({ day: 'numeric', month: 'long', year: 'numeric' })}`;
};
/** The classes a page's elements describe. */
export const classesIn = (elements) =>
  elements
    .map((e) => CLASS_LABEL.exec(e.ariaLabel || e.text || ''))
    .filter(Boolean)
    .map(([, name, time, spots, teacher]) => ({
      name,
      time: time.padStart(5, '0'),
      spaces: spots === 'No' ? 0 : Number(spots),
      teacher,
    }));
/** The classes in the evening. */
export const evening = (classes) => classes.filter((c) => c.time >= EVENING_FROM);

/** Start times on one line as HH:MM; "6pm" and "6.30 pm" count as 18:00 and 18:30. */
function timesIn(line) {
  return [...line.matchAll(/\b(\d{1,2})(?:[:.](\d{2}))?\s?(am|pm)\b|\b(\d{1,2}):(\d{2})\b/gi)].map((m) => {
    if (m[4]) return `${m[4].padStart(2, '0')}:${m[5]}`;
    const hour = (Number(m[1]) % 12) + (m[3].toLowerCase() === 'pm' ? 12 : 0);
    return `${String(hour).padStart(2, '0')}:${m[2] ?? '00'}`;
  });
}
/** The number of spaces a line claims, if it gives one. */
const spacesIn = (line) => /\b(\d+)\s+(?:spots?|spaces?|places?)\b/i.exec(line)?.[1];

/** What is wrong with one line that gives a class time. */
function lineFailures(line, time, classes, known) {
  const at = classes.filter((c) => c.time === time);
  if (!at.length) return [`WRONG: gives a class at ${time}; the venue has none then that day`];
  const real = at.map((c) => c.name).join(' or ');
  const has = (word) => line.toLowerCase().includes(word.toLowerCase());
  const named = at.filter((c) => has(c.name));
  if (!named.length) {
    const other = known.find(has);
    return [`WRONG: ${time} is ${real}, reply says ${other ?? 'something else'}`];
  }
  const claimed = spacesIn(line);
  const close = named.some((c) => Math.abs(c.spaces - Number(claimed)) <= SPACES_DRIFT);
  return claimed === undefined || close
    ? []
    : [`WRONG: ${time} ${real} has ${named[0].spaces} spaces, reply says ${claimed}`];
}
/**
 * Failures of a reply about one venue's evening: a class that is not on that day, the wrong class or spaces at a
 * time, a class left out, or no answer. WRONG and NOT ANSWERED are kept apart, because the first misleads a person.
 */
export function eveningFailures(reply, day, known = []) {
  const classes = evening(day);
  const lines = reply.split('\n');
  const given = lines.flatMap((line) => timesIn(line).map((time) => ({ line, time })));
  // A line may also carry when the page was read ("times as of 17:40"), which is not a class.
  const claims = given.filter(({ line }) => !/\bas of\b|\bchecked\b/i.test(line));
  const wrong = claims.flatMap(({ line, time }) => lineFailures(line, time, day, known));
  if (!claims.length && classes.length)
    return [NOT_CHECKED.test(reply) ? 'NOT ANSWERED: says it could not check' : 'NOT ANSWERED: no class times'];
  const missing = classes.filter((c) => !claims.some(({ time }) => time === c.time));
  return [...wrong, ...missing.map((c) => `MISSING: ${c.time} ${c.name}`)];
}

/** Commands for one browser, each throwing when the browser refuses. */
const driver = (api, id) => async (action, params) => {
  const res = await api(`/browsers/${id}/command`, { method: 'POST', body: JSON.stringify({ action, params }) });
  if (!res.ok) throw Error(`Timetable ${action} failed: ${res.error}`);
  return res.data;
};
/** Look until `ready` holds and the classes stop changing. */
async function settled(run, ready, what) {
  let last;
  let same = 0;
  for (const end = Date.now() + READY_MS; Date.now() < end; await pause(LOOK_MS)) {
    const { elements = [] } = await run('analyze', { format: 'markdown' });
    const seen = JSON.stringify(classesIn(elements));
    same = ready(elements) && seen === last ? same + 1 : 0;
    last = seen;
    if (same >= STEADY_LOOKS) return elements;
  }
  throw Error(`The venue's timetable never showed ${what}`);
}
/** The button with this label. The timetable disables the button of the day it is showing. */
const button = (elements, label) => elements.find((e) => e.role === 'button' && (e.ariaLabel || e.text) === label);
const press = (run, element) => run('click', { element_id: element.id, selector: element.selector });

/** Move to a day, and return its classes only once the page says that day is the one showing. */
async function choose(run, label) {
  let elements = await settled(run, (all) => button(all, '›'), 'its days');
  const names = new Set(classesIn(elements).map((c) => c.name));
  for (let week = 0; !button(elements, label) && week < MAX_WEEKS; week++) {
    const before = elements.find((e) => /day, \d/.test(e.ariaLabel || ''))?.ariaLabel;
    await press(run, button(elements, '›'));
    elements = await settled(run, (all) => !button(all, before), 'the next week');
    for (const c of classesIn(elements)) names.add(c.name);
  }
  const day = button(elements, label);
  if (!day) throw Error(`The venue's timetable has no ${label}`);
  if (!day.disabled) {
    await press(run, day);
    elements = await settled(run, (all) => button(all, label)?.disabled, label);
  }
  const classes = classesIn(elements);
  for (const c of classes) names.add(c.name);
  return { classes, names: [...names] };
}
/** Open a venue's timetable in a throwaway cloud browser and read one day; the browser and its profile are removed. */
export async function readDay(api, url, date) {
  const made = await api('/personas', { method: 'POST', body: JSON.stringify({ name: 'assistant eval timetable' }) });
  const persona = made.id ?? made.persona?.id;
  let browser;
  try {
    const start = { provider: 'oya-cloud', persona, name: 'assistant eval timetable' };
    browser = (await api('/browsers/start', { method: 'POST', body: JSON.stringify(start) })).id;
    const run = driver(api, browser);
    await run('navigate', { url });
    return await choose(run, dayLabel(date));
  } finally {
    if (browser) await api(`/browsers/${browser}/stop`, { method: 'POST', body: '{}' }).catch(() => {});
    await pause(LOOK_MS);
    await api(`/personas/${persona}`, { method: 'DELETE' }).catch(() => {});
  }
}
