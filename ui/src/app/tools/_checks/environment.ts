/** Locale and input checks only read browser preferences. They never ask for attached devices. */
import { sensor, units, yesNo } from './reading';
import { SEASON } from './constants';
import { UNAVAILABLE } from './read';
/** Local offset east of UTC, using the conventional sign rather than Date's inverse. */
const offset = (date: Date) => units(-date.getTimezoneOffset(), 'min');
/** Resolve a locale's default clock without formatting the visitor's current time. */
const clock = () => Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions();
/** Stable locale keys keep report imports independent of table order. */
export const LOCALE = [
  sensor(
    'formatting-locale',
    'Formatting locale',
    'locale',
    'The language and region chosen by the date formatter after locale negotiation.',
    () => Intl.DateTimeFormat().resolvedOptions().locale,
  ),
  sensor(
    'calendar',
    'Calendar',
    'name',
    'The calendar used to interpret local dates.',
    () => Intl.DateTimeFormat().resolvedOptions().calendar,
  ),
  sensor(
    'number-system',
    'Number system',
    'name',
    'The digit system selected for number formatting.',
    () => Intl.NumberFormat().resolvedOptions().numberingSystem,
  ),
  sensor(
    'hour-cycle',
    'Hour cycle',
    'cycle',
    'The default clock convention, such as h12 or h23.',
    () => clock().hourCycle,
  ),
  sensor(
    'sort-locale',
    'Sort locale',
    'locale',
    'The locale selected by the default text collator.',
    () => Intl.Collator().resolvedOptions().locale,
  ),
  sensor(
    'sort-sensitivity',
    'Sort sensitivity',
    'name',
    'Whether case, accents and variants affect the default text ordering.',
    () => Intl.Collator().resolvedOptions().sensitivity,
  ),
  sensor(
    'current-utc-offset',
    'Current UTC offset',
    'minutes',
    'Minutes east of UTC now. Negative values are west of UTC.',
    () => offset(new Date()),
  ),
  sensor('january-offset', 'January offset', 'minutes', 'UTC offset at the start of January 2026, in local time.', () =>
    offset(new Date(SEASON.year, SEASON.january, 1)),
  ),
  sensor('july-offset', 'July offset', 'minutes', 'UTC offset at the start of July 2026, in local time.', () =>
    offset(new Date(SEASON.year, SEASON.july, 1)),
  ),
  sensor(
    'plural-forms',
    'Plural forms',
    'names',
    'Grammatical number categories used for cardinal numbers in the default locale.',
    () => new Intl.PluralRules().resolvedOptions().pluralCategories?.join(', '),
  ),
];

/** Absence of a match for every alternative means the feature cannot be determined. */
export function preference(feature: string, options: string[]) {
  return options.find((v) => matchMedia('(' + feature + ': ' + v + ')').matches) ?? UNAVAILABLE;
}
/** Multiple pointer classes can be present at once. */
function pointer(value: string) {
  return preference('any-pointer', ['fine', 'coarse', 'none']) === UNAVAILABLE
    ? UNAVAILABLE
    : yesNo(matchMedia('(any-pointer: ' + value + ')').matches);
}
/** Stable input keys keep report imports independent of table order. */
export const INPUT = [
  sensor(
    'primary-pointer',
    'Primary pointer',
    'category',
    'Accuracy of the browser’s main pointing device. Coarse pointers need larger controls.',
    () => preference('pointer', ['fine', 'coarse', 'none']),
  ),
  sensor(
    'any-fine-pointer',
    'Any fine pointer',
    'state',
    'Whether at least one device can select small targets accurately.',
    () => pointer('fine'),
  ),
  sensor(
    'any-coarse-pointer',
    'Any coarse pointer',
    'state',
    'Whether at least one device has limited pointing accuracy.',
    () => pointer('coarse'),
  ),
  sensor(
    'primary-hover',
    'Primary hover',
    'state',
    'Whether the main pointer can hover without activating a control.',
    () => preference('hover', ['hover', 'none']),
  ),
  sensor('any-hover', 'Any hover', 'state', 'Whether any input can hover, including a secondary pointer.', () =>
    preference('any-hover', ['hover', 'none']),
  ),
  sensor(
    'pointer-events',
    'Pointer events',
    'state',
    'Shared mouse, pen and touch event API, independent of device presence.',
    () => yesNo(typeof PointerEvent === 'function'),
  ),
  sensor(
    'touch-events',
    'Touch events',
    'state',
    'Legacy touch event constructor. Some touch-capable browsers use pointer events instead.',
    () => yesNo(typeof TouchEvent === 'function'),
  ),
  sensor(
    'pointer-capture',
    'Pointer capture',
    'state',
    'Ability to keep receiving pointer events when a drag leaves its starting element.',
    () => yesNo(typeof Element.prototype.setPointerCapture === 'function'),
  ),
  sensor('gamepad-api', 'Gamepad API', 'state', 'Presence of the controller API. No controllers are queried.', () =>
    yesNo(typeof navigator.getGamepads === 'function'),
  ),
];
