/**
 * The page injection, composed as ONE script in ONE scope.
 *
 * Order and scope both matter. The toString mask has to be installed before
 * anything it protects, and every patch has to be able to reach it, when the
 * fingerprint and stealth layers were separate IIFEs concatenated together,
 * the fingerprint patches ran first and were never masked at all.
 *
 * Nothing here declares a global: the whole thing is a single IIFE, so a page
 * cannot see the helpers, the profile, or that any of it ran.
 */

const {
  buildMaskPreamble,
  buildStealthBody,
  buildPasskeyBody,
  buildPermissionsBody,
  buildUserAgentDataBody,
  buildChildFramesBody,
} = require('./stealth');
const { buildWorkerCoverBody } = require('./worker-cover');

/** The name a covering worker source gives its own function, so it can hand its text to the workers it starts. */
const SELF = '__w';
/** A worker source's own text, read inside the function named SELF. */
const OWN_SOURCE = `'(' + _apply(_origToString, ${SELF}, []) + ')();'`;

/**
 * @param {string[]} parts - the bodies, in order
 * @param {boolean} [coverWorkers] - stock Electron only: also cover the blob workers this scope starts (worker-cover.js)
 * @returns {string} one IIFE; without coverWorkers it is exactly what it has always been
 */
function wrap(parts, coverWorkers = false) {
  if (!coverWorkers) return `(function() {\n'use strict';\n${parts.join('\n')}\n})();`;
  return `(function ${SELF}() {\n'use strict';\n${[...parts, buildWorkerCoverBody(OWN_SOURCE)].join('\n')}\n})();`;
}

/**
 * Service-worker source for stock Electron: what navigator.userAgentData brands and platform read,
 * so a service worker that samples them answers the same Google Chrome its page does. No fingerprint
 * (service workers answer no screen, canvas or audio) and no permissions patching.
 * @param {object} userAgentMetadata - the native policy's userAgentMetadata (identity.ts)
 * @param {object} [options] - `coverWorkers`: also cover the blob workers a worker starts (worker-cover.js)
 * @returns {string} source wrapped as an IIFE, suitable for executeInMainWorld in the SW main world
 */
function buildStockWorkerScript(userAgentMetadata, options = {}) {
  return wrap([buildMaskPreamble(), buildUserAgentDataBody(userAgentMetadata)], options.coverWorkers);
}

const { buildFingerprintBody, buildWorkerBody, TIMEZONE_BODY } = require('./fingerprint');

/**
 * @param {object|null} profile - anonymity profile, or null for stealth only
 * @param {object} [options]
 * @param {boolean} [options.noPasskeyDialog] - the runtime cannot show a passkey dialog (stealth.js)
 * @param {boolean} [options.noRoamingPasskeyDialog] - the runtime answers this device's passkeys but has no dialog for a security key or phone (stealth.js)
 * @param {boolean} [options.noPermissionPrompt] - the runtime refuses what Chrome would prompt for (stealth.js)
 * @param {boolean} [options.nativeWebRTC] - keep native ICE only for direct, unmanaged desktop browsing
 * @param {object} [options.userAgentMetadata] - stock Electron only: what navigator.userAgentData says (stealth.js)
 * @param {string} [options.childFramesParam] - stock Electron only: the preload's frame runner (buildChildFramesBody)
 * @param {string} [options.workerSource] - stock Electron only: what the page's blob workers run first (worker-cover.js)
 * @returns {string} source for Page.addScriptToEvaluateOnNewDocument
 */
function buildInjectionScript(profile, options = {}) {
  const { noPasskeyDialog = false, noRoamingPasskeyDialog = false, noPermissionPrompt = false } = options;
  const { nativeWebRTC = false, userAgentMetadata = null } = options;
  const parts = [buildMaskPreamble()];
  if (userAgentMetadata) parts.push(buildUserAgentDataBody(userAgentMetadata));
  if (profile) parts.push(buildFingerprintBody(profile, { nativeWebRTC }));
  parts.push(buildStealthBody());
  if (noPasskeyDialog) parts.push(buildPasskeyBody());
  else if (noRoamingPasskeyDialog) parts.push(buildPasskeyBody({ roamingOnly: true }));
  if (noPermissionPrompt) parts.push(buildPermissionsBody());
  if (options.childFramesParam) parts.push(buildChildFramesBody(options.childFramesParam));
  if (options.workerSource) parts.push(buildWorkerCoverBody(JSON.stringify(options.workerSource)));
  return wrap(parts);
}

/**
 * A covering worker source travels inside a blob the page's own worker runs, so the page can read
 * it back (fetch(self.location)). It carries only what a worker answers with: never the persona's
 * proxy, id, name or noise seeds.
 * @param {object} profile - anonymity profile
 * @returns {object} the fields buildWorkerBody reads, and nothing else
 */
function workerPersona(profile) {
  const { platform, hardwareConcurrency, deviceMemory, languages } = profile.navigator || {};
  const { vendor, renderer, unmaskedVendor, unmaskedRenderer } = profile.webgl || {};
  return {
    navigator: { platform, hardwareConcurrency, deviceMemory, languages },
    webgl: { vendor, renderer, unmaskedVendor, unmaskedRenderer },
    webglChrome: profile.webglChrome,
    timezone: profile.timezone,
  };
}

/**
 * A worker's native-engine source: fingerprint, permissions, and the user-agent brands when the
 * engine does not reach workers natively. A service worker sampled by CreepJS or another detector
 * answers the same Google Chrome its page does.
 * @param {object} profile - anonymity profile
 * @param {object} [options] - `userAgent`, `userAgentMetadata`, `coverWorkers` (worker-cover.js), and injection options that apply to workers
 * @returns {string} source to evaluate in a paused worker before its script runs
 */
function buildWorkerScript(profile, options = {}) {
  const parts = [buildMaskPreamble()];
  if (options.userAgentMetadata) parts.push(buildUserAgentDataBody(options.userAgentMetadata));
  parts.push(buildWorkerBody(options.coverWorkers ? workerPersona(profile) : profile, options));
  // The patched engine sets a worker's time zone itself; on stock Electron a covered worker must say its page's.
  if (options.coverWorkers) parts.push(TIMEZONE_BODY);
  // A worker answers navigator.permissions too, and detectors compare it with its page.
  if (options.noPermissionPrompt) parts.push(buildPermissionsBody());
  return wrap(parts, options.coverWorkers);
}

module.exports = { buildInjectionScript, buildWorkerScript, buildStockWorkerScript };
