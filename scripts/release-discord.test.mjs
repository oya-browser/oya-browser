/** Test real Discord announcement decisions against in-memory GitHub and webhook responses only. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { announce } from './release-announcements/discord.mjs';
import { discordMessage } from './release-announcements/message.mjs';

const tag = 'v1.2.3';
const guild = '1553811299241168896';
const channel = '1583154417601880144';
const hookId = '123456789012345678';
const webhook = 'https://discord.com/api/webhooks/' + hookId + '/' + 'example'.repeat(8);
const env = {
  GITHUB_REF_NAME: tag,
  GITHUB_REF: 'refs/tags/' + tag,
  GITHUB_SHA: 'a'.repeat(40),
  GITHUB_REPOSITORY: 'oya-browser/oya-browser',
  GITHUB_EVENT_NAME: 'push',
  GITHUB_TOKEN: 'fake-github',
  DISCORD_RELEASE_WEBHOOK: webhook,
};
const notes =
  '## Unreleased\n- Future.\n## [1.2.3]\n- Tabs reopen. Second sentence.\n- Saves time.\n- Extra.\n## [1.2.2]\n- Past.';
const destination = { id: hookId, guild_id: guild, channel_id: channel };
const receipt = { channel_id: channel, id: '1553811299241168888' };

/** Record one delivery per tag, independent of any X release status. */
function fixture() {
  const f = {
    posts: [],
    states: [],
    checks: 0,
    release: { tag_name: tag, published_at: '2026', draft: false, prerelease: false },
    destination,
    reply: () => Response.json(receipt),
  };
  let record;
  const send = async (url, options) => {
    assert.equal(options.redirect, 'error');
    assert.ok(options.signal instanceof AbortSignal);
    if (url.startsWith('https://discord.com/')) {
      assert.doesNotMatch(JSON.stringify(options), /fake-github/);
      if (url === webhook) {
        f.checks++;
        return Response.json(f.destination);
      }
      assert.equal(url, webhook + '?wait=true');
      assert.equal(options.method, 'POST');
      f.posts.push(JSON.parse(options.body));
      return f.reply();
    }
    const u = new URL(url);
    assert.equal(u.origin, 'https://api.github.com');
    const path = u.pathname.split('oya-browser/oya-browser/')[1];
    if (path === 'releases/tags/' + tag) return Response.json(f.release);
    if (path === 'git/ref/tags/' + tag) return Response.json({ object: { type: 'commit', sha: env.GITHUB_SHA } });
    const body = options.body && JSON.parse(options.body);
    if (path === 'deployments' && !body) {
      assert.equal(u.searchParams.get('task'), 'announce-discord-' + tag);
      return Response.json(record ? [record] : []);
    }
    if (path === 'deployments') {
      assert.equal(body.task, 'announce-discord-' + tag);
      record = { id: 1, task: body.task, sha: body.ref };
      return Response.json(record);
    }
    assert.equal(path, 'deployments/1/statuses');
    if (!body) return Response.json(f.states.slice(-1));
    if (f.fail === body.state) throw Error(webhook);
    if (body.state === 'pending' && f.move) f.destination = { ...destination, channel_id: 'other' };
    f.states.push(body);
    return Response.json(body);
  };
  f.run = (overrides = {}) => announce({ ...env, ...overrides }, notes, send);
  return f;
}

test('Discord shares the production gate with X but has independent queues, permissions and secrets', () => {
  const flow = readFileSync(new URL('../.github/workflows/deploy-prod.yaml', import.meta.url), 'utf8');
  const job = flow.split('\n  announce-discord:\n')[1].split('\n  announce-x:\n')[0];
  const x = flow.split('\n  announce-x:\n')[1].split('\n  publish-npm:\n')[0];
  assert.equal(job.match(/^    if: .+$/m)[0], x.match(/^    if: .+$/m)[0]);
  assert.match(job, /needs: deploy\n/);
  assert.match(job, /continue-on-error: true/);
  assert.match(job, /group: announce-discord-oyabrowser\s+queue: max/);
  assert.match(job, /permissions:\s+contents: read\s+deployments: write\s+steps:/);
  assert.match(job, /name: production\s+deployment: false/);
  assert.match(job, /run: node scripts\/release-announcements\/discord.mjs/);
  assert.deepEqual(
    [...job.matchAll(/secrets\.(\w+)/g)].map((m) => m[1]),
    ['DISCORD_RELEASE_WEBHOOK'],
  );
  assert.doesNotMatch(x, /DISCORD_RELEASE_WEBHOOK/);
});

test('one confirmed post uses the tagged highlights, suppresses pings and embeds, and saves the permalink', async () => {
  const f = fixture();
  const url = 'https://discord.com/channels/' + guild + '/' + channel + '/' + receipt.id;
  assert.ok((await f.run()).message.includes(url));
  assert.match((await f.run()).message, /Already announced/);
  assert.equal(f.checks, 2);
  assert.deepEqual(f.posts, [
    {
      content:
        '**Oya Browser v1.2.3**\n\n• Tabs reopen.\n• Saves time.\n\n**[Read the release notes](https://github.com/oya-browser/oya-browser/releases/tag/v1.2.3)**\n[Oya Browser](https://oyabrowser.com) · [Developer Discord](https://discord.gg/wqSeXJPygn)',
      allowed_mentions: { parse: [] },
      flags: 4,
    },
  ]);
  assert.deepEqual(
    f.states.map((x) => x.state),
    ['pending', 'success'],
  );
  assert.equal(f.states.at(-1).log_url, url);
});

test('bounded Discord text retains the destinations with long Unicode or missing highlights', () => {
  const text = discordMessage(
    '## [1.2.3]\n- @everyone <@123> [label](https://other.example) ' +
      '🙂 '.repeat(2100) +
      '\n- ' +
      '長文 '.repeat(2100),
    tag,
  );
  assert.ok(text.length <= 2000);
  assert.equal(text.match(/https:\/\//g).length, 3);
  assert.doesNotMatch(text, /�|@|other\.example/);
  assert.match(discordMessage('## [1.2.3]\n', tag), /Maintenance and fixes/);
});

test('malformed, foreign and query-bearing URLs cannot touch a webhook', async () => {
  for (const value of [
    '',
    webhook + '?thread_id=123',
    webhook + '#extra',
    webhook + '/slack',
    webhook.replace('discord.com', 'other.example'),
    webhook.replace('https', 'http'),
    webhook.replace('discord.com', 'x@discord.com'),
  ]) {
    const f = fixture();
    assert.match((await f.run({ DISCORD_RELEASE_WEBHOOK: value })).warning, /Check the production webhook/);
    assert.deepEqual([f.posts.length, f.checks, f.states.length], [0, 0, 0]);
  }
});

test('wrong server, webhook or channel fails before reservation, even with a valid webhook URL', async () => {
  for (const change of [
    { channel_id: 'different' },
    { guild_id: 'different' },
    { id: 'other' },
    { channel_id: Number(channel) },
  ]) {
    const f = fixture();
    f.destination = { ...destination, ...change };
    assert.match((await f.run()).warning, /target channel/);
    assert.deepEqual([f.posts.length, f.states.length], [0, 0]);
  }
});

test('prereleases and manual deploys issue no Discord request', async () => {
  const f = fixture();
  f.release.prerelease = true;
  await f.run();
  f.release.prerelease = false;
  await f.run({ GITHUB_EVENT_NAME: 'workflow_dispatch' });
  assert.equal(f.checks, 0);
});

test('lost receipts or status writes stay pending, hide secrets and stop duplicate attempts', async () => {
  for (const reply of [
    () => {
      throw Error(webhook);
    },
    () => new Response(webhook, { status: 500 }),
    () => Response.json({ ...receipt, channel_id: 'wrong' }),
    () => Response.json({ ...receipt, id: 'invalid' }),
    null,
  ]) {
    const f = fixture();
    if (reply) f.reply = reply;
    else f.fail = 'success';
    for (const result of [await f.run(), await f.run()]) {
      assert.match(result.warning, /reconcile/);
      assert.ok(!result.warning.includes(webhook));
    }
    assert.equal(f.posts.length, 1);
  }
});

test('only a confirmed rejection permits a new Discord attempt', async () => {
  const f = fixture();
  f.reply = () => new Response(webhook, { status: 429 });
  const { warning } = await f.run();
  assert.match(warning, /429/);
  assert.ok(!warning.includes(webhook));
  f.reply = () => Response.json(receipt);
  assert.match((await f.run()).message, /Posted/);
  assert.deepEqual(
    f.states.map((x) => x.state),
    ['pending', 'failure', 'pending', 'success'],
  );
});

test('moving the webhook during reservation prevents delivery', async () => {
  const f = fixture();
  f.move = true;
  assert.match((await f.run()).warning, /No Discord post sent/);
  assert.equal(f.posts.length, 0);
  assert.deepEqual(
    f.states.map((x) => x.state),
    ['pending', 'failure'],
  );
});

test('a moved-channel receipt names the recovery action and leaves delivery pending', async () => {
  const f = fixture();
  f.reply = () => Response.json({ ...receipt, channel_id: 'other' });
  assert.match((await f.run()).warning, /different channel.*current channel/);
  assert.deepEqual(
    f.states.map((x) => x.state),
    ['pending'],
  );
  await f.run();
  assert.equal(f.posts.length, 1);
});
