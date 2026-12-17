# Release announcements on X and Discord

The **Announce release on X** and **Announce release on Discord** jobs run independently after a successful production deployment of an official,
published stable version tag. Manual server deployments, prereleases and failed rollouts do not post.
Posting failures appear in the job summary and warnings without blocking the release or package publishing.

## Set up Discord

In the [release channel](https://discord.com/channels/1553811299241168896/1583154417601880144),
open **Edit Channel → Integrations → Webhooks**. Create a dedicated incoming webhook named
**Oya Browser Releases** for this channel. Store its URL as `DISCORD_RELEASE_WEBHOOK` in the
[production environment](https://github.com/oya-browser/oya-browser/settings/environments).
Anyone with this URL can post to the channel. Keep it out of logs and revoke it if exposed.

CI verifies the webhook's server and channel before sending. A missing or moved webhook stops
the Discord post. Discord announcements include the version, up to two highlights, GitHub release
notes, website and developer invite. Mentions and link previews are disabled. X authorization and
GKE access are unnecessary for Discord.

The job requests a [Discord message receipt](https://docs.discord.com/developers/resources/webhook#execute-webhook)
and records its permalink. If delivery is uncertain, inspect the channel for the exact release
before reconciling its record as described below. If Discord reports a different channel, also check
the webhook's current channel for a misplaced message. No workflow rerun automatically resends a
pending announcement.

## Authorize the X posting account

Use the **Oya Browser Releases** automated app in the [X Developer Console](https://console.x.com/).
Confirm the signed-in account is @OyaBrowser. Under OAuth 2.0, generate an owner token with only
`tweet.read`, `tweet.write`, `users.read` and `offline.access` (include refresh token). Deselect both
direct-message permissions. Check that the account has enough API credits to publish.

Use the [production environment](https://github.com/oya-browser/oya-browser/settings/environments)
for all three Actions secrets. Use GitHub's secret form or `gh secret set NAME --env production`.
Limit which refs may deploy to this environment through repository policy. Environment scoping
alone does not prevent a branch workflow from requesting production access. Never paste values into a
workflow, shell command, issue, screenshot or log.

| Production environment secret | Source |
| --- | --- |
| `X_CLIENT_ID` | OAuth 2.0 client ID |
| `X_CLIENT_SECRET` | OAuth 2.0 confidential client secret |
| `X_REFRESH_TOKEN` | Initial owner refresh token |

The job uses [X's token refresh flow](https://docs.x.com/fundamentals/authentication/oauth-2-0/user-access-token).
The two-hour access token stays in memory. Each refresh token is single-use and expires after about
six months. The job queues all release tags in one concurrency group. It uses the production workload
identity and GKE configuration to get, create and replace the dedicated `oya-release-x-oauth` Secret
in namespace `oya-browser`. The application never mounts this Secret. GitHub supplies the initial
token only when the Secret is absent. An independent GitHub deployment marker with a one-way
identifier prevents reuse of the initial grant if the cluster Secret is lost. Keep that marker.
Remove the Actions seed after the first successful rotation. The job marks the Secret
as rotating, exchanges the token once and saves its successor before reserving an announcement. A failed renewal stops the post.

## Recover a failed renewal

Wait for current announcement jobs to finish. For a storage error, verify the production cluster context
and the deploy identity's Secret permissions. Inspect only the state with
`kubectl -n oya-browser get secret oya-release-x-oauth -o jsonpath='{.data.state}' | base64 --decode`.
If the state is `ready`, repair connectivity and rerun the job. If no Secret exists and the initial
grant is unused, a rerun can bootstrap it. Never reuse a spent grant.

If access expired, was revoked, the Secret was lost, or the state is stuck at `rotating`, generate
a fresh owner grant as above. Replace `X_REFRESH_TOKEN` in the production environment. Only after confirming the new
grant is stored and no jobs are active, reset the dedicated record with
`kubectl -n oya-browser delete secret oya-release-x-oauth --ignore-not-found` in the verified production
context. Rerun the announcement job with the new seed. Leave all other Secrets unchanged.

## Preview the text

Start each bullet in CHANGELOG.md with a short, complete sentence explaining what changes for users.
X reserves space for the version and three links, then scans the tagged release for complete opening
sentences that fit. Fixes for crashes or lost work come first, followed by other fixes and additions,
then remaining changes. Within each group, changelog order wins. A second highlight appears only
when both fit. If none fit, the post summarizes the release categories. Discord keeps the first two
highlights in changelog order.

Run both offline suites with `node --test scripts/release-x.test.mjs scripts/release-discord.test.mjs`.

Preview any version in the local changelog without credentials or network access. From the repository root, run

```sh
node --input-type=module -e "
  import { readFileSync } from 'node:fs'
  import { announcement, discordMessage } from './scripts/release-announcements/message.mjs'
  const notes = readFileSync('CHANGELOG.md', 'utf8')
  console.log(announcement(notes, process.argv[1]))
  console.log(discordMessage(notes, process.argv[1]))
" v1.0.386
```

## Recover a missed announcement

Each job stores a GitHub deployment with task `announce-x-vX.Y.Z` or `announce-discord-vX.Y.Z` in
`release-announcements`. A successful status prevents duplicate posts. Missing credentials create no
reservation. After fixing credentials or a confirmed rejection, rerun the announcement job for that tag.

If the job reports unconfirmed delivery, inspect the posting account or channel first. Do not rerun blindly.
Find the latest deployment with `gh api 'repos/{owner}/{repo}/deployments?environment=release-announcements&task=announce-x-vX.Y.Z'`,
substituting the correct destination and exact tag. Check its status and version. If the post exists, record a `success` status
with its URL. Only after confirming that no post was created, record `failure` and rerun the job.
Use the [GitHub deployment status API](https://docs.github.com/en/rest/deployments/statuses#create-a-deployment-status)
with `auto_inactive` set to false. An interrupted run remains pending until reconciled.
