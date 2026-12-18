/** Cancel an owned deployment fixture at an observable phase and reap it before scratch cleanup. */
import { existsSync } from 'node:fs';
import { basename } from 'node:path';
import { FIXTURE_CLOSE_MS, FIXTURE_START_MS, MARKER_POLL_MS } from './constants.js';

/** Check the phase itself, allowing slow tool startup without delaying a ready fixture. */
function pollMarker(marker, timeoutMs, resolve, reject) {
  const deadline = performance.now() + timeoutMs;
  return setInterval(() => {
    if (existsSync(marker)) resolve();
    else if (performance.now() >= deadline) reject(Error(`Timed out waiting for ${basename(marker)}`));
  }, MARKER_POLL_MS);
}

/** An early exit cannot count as cancellation, even if the wrapper returned the expected code. */
function waitForMarker(child, marker, timeoutMs) {
  let timer;
  return new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (code, signal) =>
      reject(Error(`Fixture exited before ${basename(marker)} (${signal ?? code})`)),
    );
    timer = pollMarker(marker, timeoutMs, resolve, reject);
  }).finally(() => clearInterval(timer));
}

/** Only the wrapper owns its detached script group. Signal that wrapper while it is still alive. */
function signalWrapper(child, signal) {
  if (child.pid && child.exitCode === null && child.signalCode === null) child.kill(signal);
}

/** Inherited pipes can hold the test open after a failed shutdown. Close only the test's handles. */
function forceClose(child) {
  signalWrapper(child, 'SIGKILL');
  child.stdout?.destroy();
  child.stderr?.destroy();
}

/** Give the wrapper time to clean up its own tunnel. Forced cleanup must never count as a pass. */
async function stopFixture(child, closed) {
  let forced = false;
  const timer = setTimeout(() => {
    forced = true;
    forceClose(child);
  }, FIXTURE_CLOSE_MS);
  try {
    signalWrapper(child, 'SIGTERM');
    await closed;
    if (forced) throw Error('Deployment fixture did not close after cancellation');
  } finally {
    clearTimeout(timer);
  }
}

/** Both successful and failed readiness checks must finish shutdown before the test removes its files. */
export async function cancelAtMarker(child, marker, timeoutMs = FIXTURE_START_MS) {
  const closed = new Promise((resolve) => child.once('close', resolve));
  try {
    await waitForMarker(child, marker, timeoutMs);
  } finally {
    await stopFixture(child, closed);
  }
  return closed;
}
