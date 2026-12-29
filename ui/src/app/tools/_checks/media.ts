/** Query policy and exposed media APIs only. Never enumerate devices, negotiate a peer or ask for access. */
import { bounded } from './bounded';
import { UNAVAILABLE, valueOf } from './read';

/** A feature can exist while site policy forbids its use. */
const MEDIA_APIS = {
  'Peer connections': () => typeof window.RTCPeerConnection === 'function',
  'Media capture': () => typeof navigator.mediaDevices?.getUserMedia === 'function',
  'Screen sharing': () => typeof navigator.mediaDevices?.getDisplayMedia === 'function',
  'Media recording': () => typeof window.MediaRecorder === 'function',
};

/** Query each permission independently to retain results on browsers that support just one. */
export const MEDIA_FIELDS = [...Object.keys(MEDIA_APIS), 'Camera permission', 'Microphone permission'];

/** Only the native permission vocabulary enters the report, never an exception message. */
export async function permission(name: PermissionName, signal: AbortSignal) {
  const result = await bounded(() => navigator.permissions.query({ name }), signal);
  if (typeof result === 'string') return result;
  return valueOf(() => {
    const states = { granted: 'Granted', denied: 'Denied', prompt: 'Prompt' };
    return Object.hasOwn(states, result.state) ? states[result.state] : UNAVAILABLE;
  });
}

/** All calls are read-only. This is not a network or IP test. */
export async function mediaTest(signal: AbortSignal) {
  const features = Object.values(MEDIA_APIS).map((has) => valueOf(() => (has() ? 'Available' : UNAVAILABLE)));
  const permissions = await Promise.all([permission('camera', signal), permission('microphone', signal)]);
  return [...features, ...permissions];
}
