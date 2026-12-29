/** The public routes, search previews and explanatory text for the in-tab diagnostics. */
import type { Metadata } from 'next';
import { SITE_ALTERNATE_TYPES, SITE_NAME } from '@/lib/site';
import { CANVAS, AUDIO, DISPLAY, MEDIA } from './profile-tools';

import { FONTS, GRAPHICS, CODECS, LOCALE, INPUT, PREFERENCES, CSS } from './device-tools';
import { COOKIES, STORAGE, PERMISSIONS, PRIVACY, NETWORK, TIMING, FRAMES, JAVASCRIPT } from './site-tools';
export {
  CANVAS,
  AUDIO,
  DISPLAY,
  MEDIA,
  FONTS,
  GRAPHICS,
  CODECS,
  LOCALE,
  INPUT,
  PREFERENCES,
  CSS,
  COOKIES,
  STORAGE,
  PERMISSIONS,
  PRIVACY,
  NETWORK,
  TIMING,
  FRAMES,
  JAVASCRIPT,
};

/** The test directory, also the return destination from every result. */
export const HUB = {
  title: 'Browser profile lab',
  path: '/tools',
  description:
    'Run 22 local browser tests for graphics, privacy, compatibility and performance. Compare browsers, explore charts and download JSON or PDF reports.',
};

/** Graphics checks include a bounded rendering sample with a specific workload. */
export const WEBGL = {
  id: 'webgl',
  path: '/tools/webgl-test',
  title: 'WebGL test',
  description:
    'Check WebGL 1 and 2 support, see which GPU and renderer your browser reports, and measure a short rendering sample.',
  summary: 'Check 3D support, identify the renderer and measure frame rate.',
  notes: [
    [
      'What does the WebGL test measure?',
      'WebGL draws 2D and 3D graphics in a browser. This test asks for WebGL 1 and WebGL 2 on separate canvases. If both work, it uses WebGL 2 for the renderer details and sample.',
    ],
    [
      'How is frame rate measured?',
      'For about a second, the test changes the canvas color on each animation frame and reads back a pixel to check the result. The rate depends on display refresh, tab visibility and system load. A complex 3D scene may run slower.',
    ],
    [
      'Is hardware acceleration on?',
      'A renderer such as SwiftShader indicates software rendering. A GPU name alone cannot confirm hardware acceleration. If a 3D view is blank, check your browser’s graphics settings, restart the browser and run the test again.',
    ],
  ],
} as const;

/** A human-readable set of browser signals, without generating a tracking identifier. */
export const FINGERPRINT = {
  id: 'fingerprint',
  path: '/tools/browser-fingerprint',
  title: 'Browser fingerprint',
  description:
    'Inspect the user agent, client hints, languages, time zone, hardware details and WebDriver flag this browser exposes to websites.',
  summary: 'See what sites can read about this browser and screen.',
  notes: [
    [
      'What is a browser fingerprint?',
      'Sites can combine details about your browser and device to help distinguish visits. These values can be shared by many devices or changed by privacy settings. This test shows individual values without creating a unique ID.',
    ],
    [
      'Why compare two reports?',
      'Compare the reported languages, time zone and screen size if dates or layouts differ. Client hints can provide a browser brand and platform. Some browsers omit them or limit the number of CPU threads they report.',
    ],
    [
      'What does WebDriver mean?',
      'A true value means the browser reports automation control. A false value cannot establish who is using the browser. Review the device details before sharing your report.',
    ],
  ],
} as const;

/** Capability checks distinguish a browser exposing an API from an application using it successfully. */
export const COMPATIBILITY = {
  id: 'compatibility',
  path: '/tools/browser-compatibility',
  title: 'Browser compatibility',
  description:
    'Test Canvas 2D, WebAssembly, Web Workers and WebSockets in this browser before troubleshooting a web app.',
  summary: 'Check support for drawing, running code and live connections.',
  notes: [
    [
      'Which features does this check?',
      'Canvas 2D draws text and images. WebAssembly runs compiled code. Web Workers move work off the main thread. WebSockets carry messages between a page and a server.',
    ],
    [
      'What does “Available” mean?',
      'The browser created a Canvas 2D context or exposed the named API. The test does not compile code, start a worker or open a socket. A site’s security policy or a network restriction may still prevent a feature from working.',
    ],
    [
      'What if a feature is unavailable?',
      'Try the same test in an up-to-date browser and compare the results. If both browsers expose the feature, check the affected site for a permissions message or a connection error.',
    ],
  ],
} as const;

/** Display order is shared by the directory, related links and sitemap. */
export const TOOLS = [
  FINGERPRINT,
  WEBGL,
  CANVAS,
  AUDIO,
  DISPLAY,
  MEDIA,
  COMPATIBILITY,
  FONTS,
  GRAPHICS,
  CODECS,
  LOCALE,
  INPUT,
  PREFERENCES,
  CSS,
  COOKIES,
  STORAGE,
  PERMISSIONS,
  PRIVACY,
  NETWORK,
  TIMING,
  FRAMES,
  JAVASCRIPT,
] as const;

/** Only known, static pages can select a diagnostic. */
export type Tool = (typeof TOOLS)[number];

/** Keep search snippets, canonical URLs and share previews aligned with the page a visitor opens. */
export function toolMetadata({ title, description, path }: Tool | typeof HUB): Metadata {
  const card = { title: `${title} · ${SITE_NAME}`, description, images: ['/oya-browser-poster.jpg'] };
  return {
    title,
    description,
    alternates: { canonical: path, types: SITE_ALTERNATE_TYPES },
    openGraph: { ...card, type: 'website', url: path, siteName: SITE_NAME },
    twitter: { ...card, card: 'summary_large_image' },
  };
}
