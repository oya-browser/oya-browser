/** Standalone search descriptions and usage guidance for the lab directory. */
/** Measure text width, spacing and ink bounds. */
export const FONTS = {
  id: 'fonts',
  path: '/tools/font-rendering',
  title: 'Font rendering',
  summary: 'Measure text width, spacing and ink bounds.',
  description:
    'Compare the way this browser draws the same text with generic font families, bold weight and italic styling.',
  notes: [
    [
      'How are fonts measured?',
      'A detached canvas measures “Oya Browser 0123” at 32 CSS pixels. Advance width includes spacing. Ink bounds describe the shapes themselves.',
    ],
    [
      'What changes a result?',
      'The browser chooses a local font for each generic family. Fonts and text settings can change these metrics. This test never requests a list of installed fonts.',
    ],
  ],
} as const;

/** Inspect texture limits, shader precision and extensions. */
export const GRAPHICS = {
  id: 'graphics',
  path: '/tools/webgl-limits',
  title: 'WebGL limits',
  summary: 'Inspect texture limits, shader precision and extensions.',
  description: 'Check WebGL texture sizes, shader limits, antialiasing and the extensions exposed by this browser.',
  notes: [
    [
      'What does a limit mean?',
      'Each value describes one WebGL 2 context, falling back to WebGL 1. The test asks the driver for limits without allocating textures at their maximum size.',
    ],
    [
      'How should I use the results?',
      'Compare the reported limits with a scene’s requirements. Battery settings, browser policy and graphics drivers can affect rendering independently.',
    ],
  ],
} as const;

/** Check audio and video format support. */
export const CODECS = {
  id: 'codecs',
  path: '/tools/media-codecs',
  title: 'Media codec support',
  summary: 'Check audio and video format support.',
  description:
    'Check how the built-in browser player reports support for common video and audio codecs without downloading or playing a file.',
  notes: [
    [
      'How confident is the browser?',
      'Probably is a stronger prediction than Maybe. No support reported means the player declined that exact format and codec combination.',
    ],
    [
      'Why can playback still fail?',
      'A different codec profile, encryption, bit rate or damaged file can affect real playback. Hardware decoding is a separate question.',
    ],
  ],
} as const;

/** Compare date, number and time conventions. */
export const LOCALE = {
  id: 'locale',
  path: '/tools/locale-test',
  title: 'Locale and time',
  summary: 'Compare date, number and time conventions.',
  description:
    'Inspect the browser’s default calendar, number formatting, sort order, hour cycle and local time offset.',
  notes: [
    [
      'Why do date formats differ?',
      'Formatting defaults can vary with operating system and browser preferences. This check uses a fixed sample so a ticking clock cannot create differences.',
    ],
    [
      'What about daylight saving?',
      'The offset is for today. It can change during the year even if the time zone stays the same.',
    ],
  ],
} as const;

/** Check pointer accuracy, hover and touch support. */
export const INPUT = {
  id: 'input',
  path: '/tools/input-devices',
  title: 'Input devices',
  summary: 'Check pointer accuracy, hover and touch support.',
  description:
    'Inspect input capabilities reported by browser events and CSS media queries without requesting device access.',
  notes: [
    [
      'Which pointer is primary?',
      'A laptop with a touchscreen and a mouse can report two different kinds of pointer. The primary pointer is the one the browser expects people to use most.',
    ],
    [
      'Can I identify a device?',
      'These results describe interaction capabilities. A supported event type does not establish that a particular device is attached.',
    ],
  ],
} as const;

/** Review contrast, motion and display modes. */
export const PREFERENCES = {
  id: 'preferences',
  path: '/tools/display-preferences',
  title: 'Display preferences',
  summary: 'Review contrast, motion and display modes.',
  description: 'Inspect browser preferences for motion, contrast, color, transparency and display orientation.',
  notes: [
    [
      'How should a page adapt?',
      'Check whether your site respects the visitor’s motion, contrast and color preferences. These values can come from the browser or operating system.',
    ],
    [
      'Why can a setting be unavailable?',
      'A browser may omit a media feature. Where possible the test checks both ends of a preference before reporting a value.',
    ],
  ],
} as const;

/** Test modern selectors, layout and color syntax. */
export const CSS = {
  id: 'css',
  path: '/tools/css-support',
  title: 'CSS support',
  summary: 'Test modern selectors, layout and color syntax.',
  description: 'Check the browser’s CSS parser for modern layout, sizing, scrolling, color and selector features.',
  notes: [
    [
      'What does support mean?',
      'The browser recognizes the specific CSS syntax in the description. Each feature is checked independently.',
    ],
    [
      'Will the page look right?',
      'Parsing is one part of rendering. Check layout with actual content at several viewport widths, especially when combining newer features.',
    ],
  ],
} as const;
