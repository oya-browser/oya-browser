/** Media queries describe preferences. Parser checks describe syntax, independent of visual appearance. */
import { sensor, yesNo } from './reading';
import { preference } from './environment';
/** Stable preferences keys keep report imports independent of table order. */
export const PREFERENCES = [
  sensor(
    'color-scheme',
    'Color scheme',
    'mode',
    'The page color theme requested by the browser. Light can include no preference.',
    () => preference('prefers-color-scheme', ['dark', 'light']),
  ),
  sensor('reduced-motion', 'Reduced motion', 'mode', 'Whether nonessential animated movement should be reduced.', () =>
    preference('prefers-reduced-motion', ['reduce', 'no-preference']),
  ),
  sensor('contrast', 'Contrast', 'mode', 'Whether more, less or custom contrast is requested.', () =>
    preference('prefers-contrast', ['more', 'less', 'custom', 'no-preference']),
  ),
  sensor(
    'forced-colors',
    'Forced colors',
    'mode',
    'Whether the browser replaces page colors with a restricted palette.',
    () => preference('forced-colors', ['active', 'none']),
  ),
  sensor(
    'reduced-transparency',
    'Reduced transparency',
    'mode',
    'Whether translucent surfaces should become opaque.',
    () => preference('prefers-reduced-transparency', ['reduce', 'no-preference']),
  ),
  sensor(
    'color-gamut',
    'Color gamut',
    'space',
    'Widest matching CSS gamut. This does not measure display calibration.',
    () => preference('color-gamut', ['rec2020', 'p3', 'srgb']),
  ),
  sensor(
    'dynamic-range',
    'Dynamic range',
    'range',
    'The dynamic range reported to CSS, independent of individual media files.',
    () => preference('dynamic-range', ['high', 'standard']),
  ),
  sensor(
    'orientation',
    'Orientation',
    'mode',
    'The viewport aspect orientation. This can differ from the device orientation.',
    () => preference('orientation', ['portrait', 'landscape']),
  ),
  sensor(
    'display-mode',
    'Display mode',
    'mode',
    'How the page is presented, such as in a browser tab or installed window.',
    () => preference('display-mode', ['browser', 'standalone', 'fullscreen', 'minimal-ui', 'picture-in-picture']),
  ),
  sensor(
    'display-update',
    'Display update',
    'category',
    'How frequently CSS expects the output device to refresh.',
    () => preference('update', ['fast', 'slow', 'none']),
  ),
];

/** Each query exercises one isolated syntax feature. */
const supports = (syntax: string) => yesNo(window.CSS.supports(syntax));
/** Stable css keys keep report imports independent of table order. */
export const CSS = [
  sensor(
    'container-queries',
    'Container queries',
    'state',
    'Checks size-based rules using container-type inline-size.',
    () => supports('(container-type: inline-size)'),
  ),
  sensor('subgrid', 'Subgrid', 'state', 'Checks whether nested grids can inherit their parent’s column tracks.', () =>
    supports('(grid-template-columns: subgrid)'),
  ),
  sensor(
    'parent-selector',
    'Parent selector',
    'state',
    'Checks :has() for selecting an element by its descendants.',
    () => supports('selector(:has(*))'),
  ),
  sensor('css-nesting', 'CSS nesting', 'state', 'Checks the ampersand selector used to nest style rules.', () =>
    supports('selector(&)'),
  ),
  sensor('color-mixing', 'Color mixing', 'state', 'Checks the color-mix function in the sRGB color space.', () =>
    supports('(color: color-mix(in srgb, currentColor, transparent))'),
  ),
  sensor(
    'scroll-snap',
    'Scroll snapping',
    'state',
    'Checks support for snapping a scrolled view to item boundaries.',
    () => supports('(scroll-snap-type: x mandatory)'),
  ),
  sensor(
    'dynamic-viewport',
    'Dynamic viewport',
    'state',
    'Checks the dvh unit that follows the changing viewport height.',
    () => supports('(height: 100dvh)'),
  ),
  sensor('balanced-text', 'Balanced text', 'state', 'Checks text-wrap balance for more even headline wrapping.', () =>
    supports('(text-wrap: balance)'),
  ),
  sensor('scroll-timeline', 'Scroll timeline', 'state', 'Checks scroll-driven animation timeline syntax.', () =>
    supports('(animation-timeline: scroll())'),
  ),
  sensor(
    'anchor-positioning',
    'Anchor positioning',
    'state',
    'Checks support for assigning a CSS positioning anchor name.',
    () => supports('(anchor-name: --oya)'),
  ),
  sensor('aspect-ratio', 'Aspect ratio', 'state', 'Checks intrinsic width-to-height constraints on a layout box.', () =>
    supports('(aspect-ratio: 1 / 1)'),
  ),
  sensor(
    'view-transitions',
    'View transitions',
    'state',
    'Checks naming a shared element for transitions. Motion is never started.',
    () => supports('(view-transition-name: sample)'),
  ),
];
