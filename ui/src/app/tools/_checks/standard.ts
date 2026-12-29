/** Definitions for the original seven tests. Keep the field order paired with their readbacks. */
import { reading } from './reading';
/** Stable fingerprint keys keep report imports independent of table order. */
export const FINGERPRINT = [
  reading(
    'user-agent',
    'User agent',
    'state',
    'The browser identification string visible to scripts. It can be shortened or customized.',
  ),
  reading('language', 'Language', 'state', 'The primary language tag used by this browser.'),
  reading(
    'language-preferences',
    'Language preferences',
    'state',
    'Up to eight preferred language tags in order. Sites may receive fewer.',
  ),
  reading('time-zone', 'Time zone', 'state', 'The time zone used by the default date formatter.'),
  reading(
    'screen-size',
    'Screen size',
    'CSS px',
    'Physical display bounds in CSS pixels, repeated in the screen test.',
  ),
  reading('pixel-ratio', 'Pixel ratio', 'ratio', 'Device pixels per CSS pixel, also shown in the screen test.'),
  reading(
    'webdriver',
    'WebDriver',
    'state',
    'Whether the browser declares WebDriver control. This cannot identify a visitor.',
  ),
  reading(
    'browser-brands',
    'Browser brands',
    'state',
    'Brand and major version hints, including possible compatibility entries.',
  ),
  reading(
    'platform-hint',
    'Platform hint',
    'state',
    'The platform category in low-entropy browser hints, if provided.',
  ),
  reading(
    'mobile-hint',
    'Mobile hint',
    'state',
    'Whether client hints request a mobile experience. This is independent of touch support.',
  ),
  reading(
    'logical-processors',
    'Logical processors',
    'threads',
    'Parallel threads exposed to scripts. The browser may cap this value.',
  ),
  reading(
    'max-touch-points',
    'Max touch points',
    'contacts',
    'Maximum reported simultaneous touch contacts, even when using a mouse.',
  ),
  reading(
    'plugin-count',
    'Plugin count',
    'entries',
    'Number of exposed plug-in entries, often limited to built-in PDF viewers.',
  ),
];

/** Stable webgl keys keep report imports independent of table order. */
export const WEBGL = [
  reading('webgl-1', 'WebGL 1', 'state', 'Whether a separate WebGL 1 context was created and remained valid.'),
  reading('webgl-2', 'WebGL 2', 'state', 'Whether the browser supplied the newer WebGL 2 drawing context.'),
  reading(
    'gpu-vendor',
    'GPU vendor',
    'state',
    'The graphics provider string. Privacy settings can substitute a general name.',
  ),
  reading('renderer', 'Renderer', 'state', 'The driver or software renderer reported by the selected context.'),
  reading(
    'rendering-sample',
    'Rendering sample',
    'fps',
    'Verified canvas clears per second, limited by display scheduling and readback cost.',
  ),
];

/** Stable canvas keys keep report imports independent of table order. */
export const CANVAS = [
  reading(
    'drawing-size',
    'Drawing size',
    'px',
    'Fixed backing dimensions used for both drawings. Display scaling does not change them.',
  ),
  reading('text-width', 'Text width', 'px', 'The canvas advance width of the text sample at its fixed font size.'),
  reading('pixel-readback', 'Pixel readback', 'state', 'Whether the two drawings returned matching RGBA pixels.'),
  reading(
    'different-pixels',
    'Different pixels',
    'pixels',
    'Pixel locations where at least one channel changed between drawings.',
  ),
];

/** Stable audio keys keep report imports independent of table order. */
export const AUDIO = [
  reading(
    'offline-rendering',
    'Offline rendering',
    'state',
    'Whether the browser returned a finite offline signal without playing it.',
  ),
  reading(
    'sample-rate',
    'Sample rate',
    'Hz',
    'Audio samples per second in the generated buffer. The test requests 48 kHz.',
  ),
  reading('samples', 'Samples', 'samples', 'Samples actually read from the short mono buffer.'),
  reading('peak-level', 'Peak level', 'amplitude', 'Largest absolute sample amplitude relative to full scale.'),
  reading('rms-level', 'RMS level', 'amplitude', 'Root mean square amplitude across the buffer, including the fade.'),
];

/** Stable display keys keep report imports independent of table order. */
export const DISPLAY = [
  reading(
    'screen',
    'Screen',
    'CSS px',
    'Reported screen width and height in CSS pixels, possibly rounded for privacy.',
  ),
  reading('viewport', 'Viewport', 'CSS px', 'Layout area inside this browser window, including any scrollbar.'),
  reading(
    'visual-viewport',
    'Visual viewport',
    'CSS px',
    'The visible part of the layout after pinch zoom or a virtual keyboard.',
  ),
  reading(
    'pixel-ratio',
    'Pixel ratio',
    'ratio',
    'Reported device pixels per CSS pixel. Browser zoom can affect this ratio.',
  ),
  reading('color-depth', 'Color depth', 'bits', 'Reported bits per display pixel, which may be normalized.'),
  reading(
    'text-rectangle',
    'Text rectangle',
    'CSS px',
    'Width and height of the first line box for a fixed 16 px text sample.',
  ),
];

/** Stable media keys keep report imports independent of table order. */
export const MEDIA = [
  reading(
    'peer-connections',
    'Peer connections',
    'state',
    'Availability of the peer connection constructor. No connection is opened.',
  ),
  reading('media-capture', 'Media capture', 'state', 'Whether an API for camera or microphone requests is present.'),
  reading(
    'screen-sharing',
    'Screen sharing',
    'state',
    'Whether a page can request a display stream. No screen is captured.',
  ),
  reading(
    'media-recording',
    'Media recording',
    'state',
    'Whether the browser exposes a stream recorder. Codec support can vary.',
  ),
  reading(
    'camera-permission',
    'Camera permission',
    'state',
    'Access state on this site. The site policy may block camera use.',
  ),
  reading(
    'microphone-permission',
    'Microphone permission',
    'state',
    'Access state on this site. No audio is recorded.',
  ),
];

/** Stable compatibility keys keep report imports independent of table order. */
export const COMPATIBILITY = [
  reading('canvas-2d', 'Canvas 2D', 'state', 'Whether the browser creates a two-dimensional canvas drawing context.'),
  reading('webassembly', 'WebAssembly', 'state', 'Whether the WebAssembly module instantiation API is present.'),
  reading(
    'web-workers',
    'Web Workers',
    'state',
    'Whether a background worker constructor exists. No worker is started.',
  ),
  reading(
    'websockets',
    'WebSockets',
    'state',
    'Whether the browser exposes a socket constructor. No connection is attempted.',
  ),
];
