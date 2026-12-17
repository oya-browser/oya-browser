/** Renew the dedicated X account grant once. Never log response bodies or retry an uncertain renewal. */
import { AUTH_REJECTED, MAX_TOKEN_LENGTH, NETWORK_MS, TOKEN_URL } from './constants.mjs';

/** Confidential OAuth clients authenticate separately from the user grant. */
function headers(env) {
  const pair = env.X_CLIENT_ID + ':' + env.X_CLIENT_SECRET;
  return {
    Authorization: 'Basic ' + Buffer.from(pair).toString('base64'),
    'Content-Type': 'application/x-www-form-urlencoded',
  };
}

/** Do not allow malformed values to become request headers or stored secrets. */
function token(value) {
  if (typeof value !== 'string' || value.length > MAX_TOKEN_LENGTH || !/^[\x21-\x7e]+$/.test(value))
    throw Error('Invalid OAuth token');
  return value;
}

/** The endpoint and redirect policy are fixed, including on a failed refresh. */
function renew(send, env, refresh) {
  return send(TOKEN_URL, {
    method: 'POST',
    headers: headers(env),
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: token(refresh) }),
    redirect: 'error',
    signal: AbortSignal.timeout(NETWORK_MS),
  });
}

/**
 * Keep the grant available after a failed history lookup. Lock it before recording first use so
 * two workers cannot exchange the same token even if they observed the same history.
 */
async function claim(store, seed, bootstrap) {
  const { refresh, initial, lock } = store.read(seed);
  const consume = initial ? await bootstrap() : undefined;
  const commit = lock();
  if (initial) await consume();
  return { refresh, commit };
}

/** A lost response or write requires a fresh grant. Expose only static operator guidance. */
export async function authorize(send, env, store, bootstrap) {
  try {
    const { refresh, commit } = await claim(store, env.X_REFRESH_TOKEN, bootstrap);
    const response = await renew(send, env, refresh);
    if (AUTH_REJECTED.has(response.status))
      return { warning: 'No X post sent. Reauthorize the release app and rerun this announcement.' };
    return await persist(response, refresh, commit);
  } catch {
    return { warning: 'No X post sent. Check credential storage. Restore access or reauthorize before retrying.' };
  }
}

/** Keep only the replacement grant at rest. The access token lives for this invocation. */
async function persist(response, refresh, commit) {
  if (!response.ok) throw Error('Renewal unavailable');
  const grant = await response.json();
  if (grant.token_type?.toLowerCase() !== 'bearer' || grant.refresh_token === refresh)
    throw Error('Missing replacement');
  await commit(token(grant.refresh_token));
  return { access: token(grant.access_token) };
}
