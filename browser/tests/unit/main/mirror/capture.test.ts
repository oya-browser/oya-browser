/** Browser imports cannot launch a competitor or attach an internal debugging transport. */
import { it } from 'node:test';
import assert from 'node:assert/strict';
import { loginSources } from '../../../../src/main/mirror/locate.ts';
import { requireOfflineSource } from '../../../../src/main/mirror/capture.ts';

it('Chromium profile import refuses Windows, where cookies are bound to the browser itself', () => {
  assert.throws(
    () => requireOfflineSource({ kind: 'chromium', name: 'Chrome' } as any, 'win32'),
    /native cookie decryption is unsupported/,
  );
});
it('Chromium profile import reads macOS profiles natively, with the Keychain key', () => {
  assert.doesNotThrow(() => requireOfflineSource({ kind: 'chromium', name: 'Chrome' } as any, 'darwin'));
});
it('picks a readable browser by default: on Windows never Chrome or Edge, only Firefox', () => {
  const installed = [{ id: 'edge' }, { id: 'chrome' }, { id: 'firefox' }] as any;
  const ids = (platform: string, list = installed) => loginSources(list, platform).map((s) => s.id);
  assert.deepEqual(ids('win32'), ['firefox']);
  assert.deepEqual(ids('win32', installed.slice(0, 2)), [], 'none is "nothing to import", not a failure');
  assert.deepEqual(ids('darwin'), ['edge', 'chrome', 'firefox']);
});
it('offline Firefox import remains available without launching a browser', () => {
  assert.doesNotThrow(() => requireOfflineSource({ kind: 'firefox', name: 'Firefox' } as any));
});
