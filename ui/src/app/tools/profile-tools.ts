/** The hands-on rendering and permissions checks share copy with their individual search pages. */
export const CANVAS = {
  id: 'canvas',
  title: 'Canvas test',
  path: '/tools/canvas-test',
  description:
    'Draw the same text and shapes twice, inspect the actual image and see how many pixels changed between the two reads.',
  summary: 'Compare two drawings, pixel by pixel.',
  notes: [
    [
      'What does this draw?',
      'Two separate canvases render the same type and geometric shapes at the same size. The preview shows the first readback. The test compares all four color channels at each pixel.',
    ],
    [
      'Why might pixels change?',
      'Browser privacy settings can alter a readback or block it entirely. Differences can also reflect the graphics environment. An identical result only describes these two drawings in this tab.',
    ],
    [
      'What happens to the image?',
      'The preview stays in memory while the report is open. Copying the results includes only the measurements. Clear the report to discard the image.',
    ],
  ],
} as const;

/** Offline rendering produces real samples without playing audio or asking for microphone access. */
export const AUDIO = {
  id: 'audio',
  title: 'Web Audio test',
  path: '/tools/web-audio-test',
  description:
    'Render a short sine wave silently in your browser. Inspect its waveform, sample rate, peak level and RMS level.',
  summary: 'Render a silent signal and inspect the waveform.',
  notes: [
    [
      'Will I hear anything?',
      'No. An offline audio context calculates samples in memory. This check never opens a microphone or connects to a speaker.',
    ],
    [
      'How do I read the waveform?',
      'The line traces a 220 Hz tone that fades in and out over 24 milliseconds. Peak is the largest absolute sample. RMS measures the effective level across all samples, including the fades.',
    ],
    [
      'Why is the result unavailable?',
      'Some browsers limit offline rendering or do not implement it. A missing result tells you about this API in the current tab, regardless of whether your audio hardware works.',
    ],
  ],
} as const;

/** A browser's layout viewport can differ substantially from the display's reported size. */
export const DISPLAY = {
  id: 'display',
  title: 'Screen and viewport test',
  path: '/tools/screen-test',
  description:
    'Compare screen and viewport dimensions, pixel ratio and the rectangle your browser measures for a sample of text.',
  summary: 'Compare screen size, zoom and text layout.',
  notes: [
    [
      'Why are there two outlines?',
      'The screen is the display size reported by the browser. The viewport is the space available to the page inside the window. Both outlines use the same scale and a shared origin.',
    ],
    [
      'What does a client rectangle measure?',
      'The test measures the layout box of “Oya Browser” in the page font at 16 CSS pixels. Font availability, scaling and rounding can change its dimensions. The measurement element is removed immediately.',
    ],
    [
      'How can I compare layouts?',
      'Run the test, resize the window or adjust the zoom, then run it again. Compare CSS pixel sizes and the device pixel ratio. Pinch zoom can change the visual viewport independently.',
    ],
  ],
} as const;

/** Report API presence and policy separately without opening a device or an ICE connection. */
export const MEDIA = {
  id: 'media',
  title: 'WebRTC and media test',
  path: '/tools/webrtc-test',
  description:
    'Check WebRTC support, media APIs and camera and microphone permission states without prompting or opening a connection.',
  summary: 'Inspect media support and permissions without prompts.',
  notes: [
    [
      'Why do I see “Denied”?',
      'Oya’s site policy disables camera and microphone access on these pages. A denied state here can come from that policy, browser settings or your own choice. Other sites can report different states.',
    ],
    [
      'Does this check for IP leaks?',
      'No. This page never opens a peer connection, gathers network candidates or contacts an IP lookup service. WebRTC availability says only that the browser exposes the API.',
    ],
    [
      'Does “Prompt” ask for access?',
      'The permission query only reads the state. Prompt means an access request may require your approval. The test does not request access, list devices or start recording.',
    ],
  ],
} as const;
