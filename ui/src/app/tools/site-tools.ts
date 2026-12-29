/** Standalone search descriptions and usage guidance for the lab directory. */
/** Test a temporary first-party cookie. */
export const COOKIES = {
  id: 'cookies',
  path: '/tools/cookie-test',
  title: 'First-party cookies',
  summary: 'Test a temporary first-party cookie.',
  description:
    'Check whether a short-lived test cookie can be set, read and removed on this origin. Existing cookies are left alone.',
  notes: [
    [
      'What does this write?',
      'When Cookie Store is available, the test writes one random, same-site key under /tools and removes it immediately. Its expiry is one minute as a fallback.',
    ],
    [
      'Does this check third-party cookies?',
      'This page tests its own site only. It never embeds another site or lists existing cookies. An unavailable Cookie Store API may still allow cookies.',
    ],
  ],
} as const;

/** Try temporary writes and check storage APIs. */
export const STORAGE = {
  id: 'storage',
  path: '/tools/storage-test',
  title: 'Browser storage',
  summary: 'Try temporary writes and check storage APIs.',
  description:
    'Test local and session storage with disposable keys and inspect database, file storage and cache API availability.',
  notes: [
    [
      'What does this save?',
      'Each write uses a fresh random key with a fixed test value. The check reads back only that key and removes it before returning.',
    ],
    [
      'Will data persist?',
      'A successful read tells you about the current page. Quotas, private mode and clearing site data can affect later visits.',
    ],
  ],
} as const;

/** Read permission states without prompts. */
export const PERMISSIONS = {
  id: 'permissions',
  path: '/tools/permissions-test',
  title: 'Site permissions',
  summary: 'Read permission states without prompts.',
  description:
    'Check this origin’s location, notification, clipboard and other permissions without requesting access or reading private content.',
  notes: [
    [
      'What does Prompt mean?',
      'The browser may ask for a decision if the site requests the feature. This test only queries permission states.',
    ],
    [
      'Why is access denied?',
      'Browser preferences, enterprise rules and this site’s policy can restrict access. A blocked query can also mean the browser does not expose that permission.',
    ],
  ],
} as const;

/** See privacy signals and document isolation. */
export const PRIVACY = {
  id: 'privacy',
  path: '/tools/privacy-settings',
  title: 'Privacy signals',
  summary: 'See privacy signals and document isolation.',
  description:
    'Review tracking preferences, secure context status, page isolation and storage access signals visible inside this document.',
  notes: [
    [
      'What can a site learn?',
      'Some browsers send a privacy preference or restrict access to storage. Other protections work without exposing an indicator to the page.',
    ],
    [
      'Is this a tracking test?',
      'These signals cannot prove a tracker was blocked. The check loads no trackers, third-party frames or remote probes.',
    ],
  ],
} as const;

/** Read connection estimates and delivery details. */
export const NETWORK = {
  id: 'network',
  path: '/tools/network-test',
  title: 'Network conditions',
  summary: 'Read connection estimates and delivery details.',
  description:
    'Inspect the connection type, data saver preference, estimated latency and transfer details already available to this page.',
  notes: [
    [
      'Is this a speed test?',
      'The estimates come from your browser. The transfer size and protocol belong to the current document load. No new transfer is started.',
    ],
    [
      'Where are my public IP and DNS resolver?',
      'Identifying either requires an outside observer. This test makes no such request. See Navigation timing for the duration of the original DNS step.',
    ],
  ],
} as const;

/** Trace DNS, connection and document milestones. */
export const TIMING = {
  id: 'timing',
  path: '/tools/navigation-timing',
  title: 'Navigation timing',
  summary: 'Trace DNS, connection and document milestones.',
  description:
    'Break down the current document load into DNS lookup, connection, server response, download and rendering milestones.',
  notes: [
    [
      'What does zero mean?',
      'Reuse of a connection, a cached address or a coarse browser timer can produce a zero duration. A DNS interval cannot identify a resolver or reveal a leak.',
    ],
    [
      'Which page is measured?',
      'The most recent full document navigation supplies these values. Client-side navigation may retain the previous document’s timing. Reload here to measure this URL.',
    ],
  ],
} as const;

/** Chart the time between animation frames. */
export const FRAMES = {
  id: 'frames',
  path: '/tools/frame-pacing',
  title: 'Frame pacing',
  summary: 'Chart the time between animation frames.',
  description: 'See how evenly this tab receives animation callbacks with a short interactive frame time chart.',
  notes: [
    [
      'How do I read the line?',
      'Each point is the time in milliseconds between two animation callbacks. A tall spike is a longer wait. The median describes a typical interval.',
    ],
    [
      'What affects the sample?',
      'Display refresh, background activity and power settings affect the result. Keep the tab visible. The short test measures callback timing rather than GPU throughput.',
    ],
  ],
} as const;

/** Time a repeatable workload in small batches. */
export const JAVASCRIPT = {
  id: 'javascript',
  path: '/tools/javascript-benchmark',
  title: 'JavaScript benchmark',
  summary: 'Time a repeatable workload in small batches.',
  description:
    'Compare JavaScript execution times for fixed batches of numeric array work, with a chart of every measured pass.',
  notes: [
    [
      'What runs?',
      'Each pass fills a small typed array using a fixed sequence of integer operations. The browser gets a break between passes. The output is checked for consistency.',
    ],
    [
      'How do I compare browsers?',
      'Keep the device and power settings constant. A short synthetic workload can reflect warm-up or timer rounding and cannot predict an entire application’s speed.',
    ],
  ],
} as const;
