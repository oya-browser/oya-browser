/** Announce a published Oya release only from the production tag job. Never retry an ambiguous delivery. */
import { eligible, run } from './run.mjs';
import { fileURLToPath } from 'node:url';
import { announcement } from './message.mjs';
import { authorize } from './oauth.mjs';
import { tokenStore } from './store.mjs';
import { post } from './publish.mjs';
import { prepare } from './record.mjs';

/** A known rejection permits another attempt. Timeouts and unreadable replies keep the reservation. */
async function deliver(send, access, tag, text, update) {
  const { url, rejected } = await post(send, access, tag, text);
  if (rejected) {
    await update('failure');
    return {
      warning: 'X rejected ' + tag + ' (HTTP ' + rejected + '). Check write access and credentials before rerunning.',
    };
  }
  await update('success', url);
  return { message: '[Posted ' + tag + ' on X.](' + url + ')' };
}

/** Leave an operator-visible outcome when a new send would be unsafe. */
function skipped(state, tag) {
  if (state === 'success') return { message: 'Already announced ' + tag + '. Skipped.' };
  if (state === 'moved') return { warning: 'Tag no longer matches this deployment. Check the release commit.' };
  if (state === 'unpublished')
    return { warning: 'No matching published stable GitHub release. Check the release before rerunning.' };
  return {
    warning: 'Delivery unconfirmed. Check X for ' + tag + ' and reconcile the announcement record before retrying.',
  };
}

/** Never print service exceptions. They can contain request metadata. */
export async function announce(env, markdown, send, store = tokenStore(env.NAMESPACE)) {
  if (!eligible(env)) return { message: 'Skipped. This is not an official stable tag push.' };
  if (!env.X_CLIENT_ID?.trim() || !env.X_CLIENT_SECRET?.trim())
    return { warning: 'No X post sent. Configure the release app and authorize the intended account.' };
  const tag = env.GITHUB_REF_NAME;
  const text = announcement(markdown, tag);
  const plan = await prepare(send, env, tag, 'x');
  if (!plan.reserve) return skipped(plan.state, tag);
  return publish(send, env, tag, text, store, plan);
}

/** Persist the replacement token before recording a possible send. */
async function publish(send, env, tag, text, store, { reserve, bootstrap }) {
  const { access, warning } = await authorize(send, env, store, bootstrap);
  if (warning) return { warning };
  const update = await reserve();
  return deliver(send, access, tag, text, update).catch(() => skipped('pending', tag));
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  run(announce, 'X').catch(() => {
    console.error('Could not verify the release or record the announcement. Check X and GitHub deployment history.');
    process.exitCode = 1;
  });
