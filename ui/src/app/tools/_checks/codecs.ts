/** Media declarations are checked in detached players without creating sources. */
import { sensor } from './reading';
/** Preserve the difference between a negative prediction and a missing API. */
function playable(type: string) {
  const player = document.createElement(type.startsWith('video') ? 'video' : 'audio');
  return player.canPlayType(type) || 'No support reported';
}
/** Stable codecs keys keep report imports independent of table order. */
export const CODECS = [
  sensor(
    'h-264',
    'H.264',
    'prediction',
    'Baseline AVC video in an MP4 container. The prediction applies to this format only.',
    () => playable('video/mp4; codecs="avc1.42E01E"'),
  ),
  sensor(
    'hevc',
    'HEVC',
    'prediction',
    'High Efficiency Video Coding in an MP4 container. The prediction applies to this format only.',
    () => playable('video/mp4; codecs="hvc1.1.6.L93.B0"'),
  ),
  sensor(
    'av1',
    'AV1',
    'prediction',
    'AV1 Main profile in an MP4 container. The prediction applies to this format only.',
    () => playable('video/mp4; codecs="av01.0.05M.08"'),
  ),
  sensor('vp9', 'VP9', 'prediction', 'VP9 video in a WebM container. The prediction applies to this format only.', () =>
    playable('video/webm; codecs="vp9"'),
  ),
  sensor('vp8', 'VP8', 'prediction', 'VP8 video in a WebM container. The prediction applies to this format only.', () =>
    playable('video/webm; codecs="vp8"'),
  ),
  sensor(
    'aac',
    'AAC',
    'prediction',
    'Low-complexity AAC audio in an MP4 container. The prediction applies to this format only.',
    () => playable('audio/mp4; codecs="mp4a.40.2"'),
  ),
  sensor(
    'mp3',
    'MP3',
    'prediction',
    'MPEG audio playback without an additional container. The prediction applies to this format only.',
    () => playable('audio/mpeg'),
  ),
  sensor(
    'opus',
    'Opus',
    'prediction',
    'Opus audio carried in an Ogg container. The prediction applies to this format only.',
    () => playable('audio/ogg; codecs="opus"'),
  ),
  sensor(
    'vorbis',
    'Vorbis',
    'prediction',
    'Vorbis audio in an Ogg container. The prediction applies to this format only.',
    () => playable('audio/ogg; codecs="vorbis"'),
  ),
  sensor(
    'flac',
    'FLAC',
    'prediction',
    'Lossless FLAC audio in its native container. The prediction applies to this format only.',
    () => playable('audio/flac'),
  ),
  sensor(
    'pcm',
    'PCM',
    'prediction',
    'Uncompressed linear samples in a WAV file. The prediction applies to this format only.',
    () => playable('audio/wav; codecs="1"'),
  ),
];
