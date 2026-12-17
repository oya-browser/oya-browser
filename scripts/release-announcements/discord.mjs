/** Send a single confirmed announcement to the designated Discord channel. The webhook is a secret. */
import { fileURLToPath } from 'node:url';
import { CHANNEL, GUILD, DISCORD_REJECTED, NETWORK_MS, SUPPRESS_EMBEDS } from './constants.mjs';
import { eligible, run } from './run.mjs';
import { discordMessage } from './message.mjs';
import { prepare } from './record.mjs';

/** Only a canonical incoming webhook is accepted. Reject overrides, extra paths and credentials. */
const WEBHOOK = /^https:\/\/discord\.com\/api\/(?:v10\/)?webhooks\/([1-9]\d{16,19})\/[A-Za-z0-9._-]{30,200}$/;
const MISCONFIGURED = 'No Discord post sent. Check the production webhook and target channel.';

/** Verify the current destination before reserving. A moved webhook must not silently post elsewhere. */
async function matches(send, webhook) {
  const match = WEBHOOK.exec(webhook);
  if (!match || match[0] !== webhook) return false;
  try {
    const r = await send(webhook, { redirect: 'error', signal: AbortSignal.timeout(NETWORK_MS) });
    if (!r.ok) return false;
    const info = await r.json();
    return info.id === match[1] && info.guild_id === GUILD && info.channel_id === CHANNEL;
  } catch {
    return false;
  }
}

/** Do not ping users, roles or everyone, or expand links into noisy previews. */
function request(content) {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ content, allowed_mentions: { parse: [] }, flags: SUPPRESS_EMBEDS }),
    redirect: 'error',
    signal: AbortSignal.timeout(NETWORK_MS),
  };
}

/** A failed destination recheck is known to precede delivery. Rejections are also safe to retry. */
async function unsent(update, warning) {
  await update('failure');
  return { warning };
}

/** Recheck after GitHub writes. Only a confirmed Discord receipt can close the reservation. */
async function deliver(send, webhook, tag, content, update) {
  if (!(await matches(send, webhook))) return unsent(update, MISCONFIGURED);
  const response = await send(webhook + '?wait=true', request(content));
  if (DISCORD_REJECTED.has(response.status))
    return unsent(
      update,
      'Discord rejected ' + tag + ' (HTTP ' + response.status + '). Check the webhook before retrying.',
    );
  return confirm(response, tag, update);
}

/** A webhook moved during the request can deliver elsewhere. Preserve the pending record for inspection. */
async function confirm(response, tag, update) {
  const link = await receipt(response);
  if (!link)
    return {
      warning:
        'Discord reported a different channel. Check the webhook’s current channel for ' +
        tag +
        ' and reconcile its record before retrying.',
    };
  await update('success', link);
  return { message: '[Posted ' + tag + ' on Discord.](' + link + ')' };
}

/** Build the permalink locally from the expected destination and returned message ID. */
async function receipt(response) {
  if (!response.ok) throw Error('Discord delivery unconfirmed');
  const message = await response.json();
  if (typeof message.channel_id === 'string' && message.channel_id !== CHANNEL) return null;
  if (message.channel_id !== CHANNEL || typeof message.id !== 'string' || !/^[1-9]\d{16,19}$/.test(message.id))
    throw Error('Discord receipt unavailable');
  return 'https://discord.com/channels/' + GUILD + '/' + CHANNEL + '/' + message.id;
}

/** Do not include request exceptions, third-party response bodies or secret URLs in job logs. */
function skipped(state, tag) {
  if (state === 'success') return { message: 'Already announced ' + tag + ' on Discord. Skipped.' };
  if (state === 'moved' || state === 'unpublished')
    return { warning: 'No Discord post sent. Check the published release and tag commit.' };
  return { warning: 'Check Discord for ' + tag + ' and reconcile its announcement record before retrying.' };
}

/** A release must pass the same checks as X, but Discord has its own reservation and delivery result. */
export async function announce(env, markdown, send) {
  if (!eligible(env)) return { message: 'Skipped. This is not an official stable tag push.' };
  const { GITHUB_REF_NAME: tag, DISCORD_RELEASE_WEBHOOK: webhook } = env;
  if (!webhook) return { warning: MISCONFIGURED };
  const content = discordMessage(markdown, tag);
  const plan = await prepare(send, env, tag, 'discord');
  if (!plan.reserve) return skipped(plan.state, tag);
  if (!(await matches(send, webhook))) return { warning: MISCONFIGURED };
  const update = await plan.reserve();
  return deliver(send, webhook, tag, content, update).catch(() => skipped('pending', tag));
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  run(announce, 'Discord').catch(() => {
    console.error('Check the published release, Discord channel and GitHub deployment history before retrying.');
    process.exitCode = 1;
  });
