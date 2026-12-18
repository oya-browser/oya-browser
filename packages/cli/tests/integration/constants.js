/** Deadlines for the local deployment fixtures. Production deployment timeouts are independent. */

/** Allow the built installer and its fake prerequisite tools to start on a busy test host. */
export const FIXTURE_START_MS = 15_000;
/** Observe the marker while the fake request is still in flight. */
export const MARKER_POLL_MS = 10;
/** Give the wrapper its full DEPLOY_KILL_MS grace period to stop its own descendants first. */
export const FIXTURE_CLOSE_MS = 45_000;
/** A detached stand-in must exit on its own if the wrapper dies before it can cancel the script. */
export const FIXTURE_HOLD_SECONDS = 20;
/** The fake tunnel uses Node timers while its shell uses seconds. */
export const FIXTURE_HOLD_MS = FIXTURE_HOLD_SECONDS * 1_000;
