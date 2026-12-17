/** One bounded, user-authorized request. Never log a signed header or third-party response body. */
import { CREATED, NETWORK_MS, POST_URL, REJECTED } from './constants.mjs';

/** The API idempotency header is additional protection, never the durable record. */
function signedHeaders(access, tag) {
  return {
    Authorization: 'Bearer ' + access,
    'Content-Type': 'application/json',
    'Idempotency-Key': 'oya-browser-' + tag,
  };
}

/** Send exactly once and only record a confirmed post ID. */
export async function post(send, access, tag, text) {
  const response = await send(POST_URL, {
    method: 'POST',
    headers: signedHeaders(access, tag),
    body: JSON.stringify({ text }),
    redirect: 'error',
    signal: AbortSignal.timeout(NETWORK_MS),
  });
  return receipt(response);
}

/** Missing confirmation leaves the deployment pending for manual reconciliation. */
async function receipt(response) {
  if (REJECTED.has(response.status)) return { rejected: response.status };
  if (response.status !== CREATED) throw Error('Unconfirmed X delivery');
  const id = (await response.json()).data?.id;
  if (typeof id !== 'string' || !/^[1-9]\d{0,20}$/.test(id)) throw Error('No post ID');
  return { url: 'https://x.com/i/status/' + id };
}
