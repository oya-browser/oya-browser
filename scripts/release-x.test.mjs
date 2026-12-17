/** Exercise the real announcement workflow with in-memory GitHub records and a fake X endpoint only. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { tokenStore } from './release-announcements/store.mjs';
import { announce } from './release-announcements/x.mjs';
import { announcement, discordMessage } from './release-announcements/message.mjs';
import {
  DISCORD,
  HOME,
  LINK_WEIGHT,
  LIMIT,
  POST_URL,
  TOKEN_URL,
  SECRET_NAME,
} from './release-announcements/constants.mjs';

const CREDENTIALS = ['X_CLIENT_ID', 'X_CLIENT_SECRET', 'X_REFRESH_TOKEN'];
const tag = 'v1.2.3';
const env = {
  GITHUB_SHA: 'a'.repeat(40),
  GITHUB_REF: 'refs/tags/' + tag,
  GITHUB_REF_NAME: tag,
  GITHUB_EVENT_NAME: 'push',
  GITHUB_REPOSITORY: 'oya-browser/oya-browser',
  GITHUB_TOKEN: 'fixture',
  ...Object.fromEntries(CREDENTIALS.map((name) => [name, 'fixture/' + name])),
};
const release = { tag_name: tag, draft: false, prerelease: false, published_at: '2026-01-01' };
const notes =
  '## Unreleased\n- Do not tweet.\n## [1.2.3](test)\n- [Faster](https://other.example) tabs. Second sentence.\n- New theme.\n- Third change.\n## [1.2.2]\n- Earlier change.';
const accepted = () => Response.json({ data: { id: '12345' } }, { status: 201 });

/** A deployment is persistent even when the runner loses the result of a request. */
function fixture(reply = accepted, meta = release, statusFail = '', commit = env.GITHUB_SHA) {
  const calls = [],
    states = [];
  let record;
  const markers = new Map();
  const identity = rotation();
  const send = async (url, opts) => {
    assert.equal(opts.redirect, 'error');
    assert.ok(opts.signal instanceof AbortSignal);
    if (url === TOKEN_URL) return identity.exchange(opts);
    if (url === POST_URL) {
      assert.equal(identity.saved, true);
      calls.push(opts);
      return reply();
    }
    assert.equal(opts.headers.Authorization, 'Bearer fixture');
    const path = new URL(url).pathname.split('oya-browser/oya-browser/')[1];
    if (path === 'releases/tags/' + tag) return Response.json(meta);
    if (path === 'git/ref/tags/' + tag) return Response.json({ object: { type: 'tag', sha: 'b'.repeat(40) } });
    if (path === 'git/tags/' + 'b'.repeat(40)) return Response.json({ object: { type: 'commit', sha: commit } });
    if (path === 'deployments/2/statuses') return Response.json({ state: 'success' });
    if (path === 'deployments') {
      const task = opts.body ? JSON.parse(opts.body).task : new URL(url).searchParams.get('task');
      if (task.startsWith('initialize-x-')) {
        assert.match(task, /^initialize-x-[a-f0-9]{64}$/);
        if (!opts.body && identity.fail === 'history') return new Response(null, { status: 503 });
        if (!opts.body) return Response.json(markers.has(task) ? [markers.get(task)] : []);
        markers.set(task, { id: 2, sha: JSON.parse(opts.body).ref, task });
        return Response.json(markers.get(task));
      }
    }
    if (path === 'deployments' && !opts.body) return Response.json(record ? [record] : []);
    if (path === 'deployments') {
      record = { id: 1, sha: JSON.parse(opts.body).ref, task: JSON.parse(opts.body).task };
      return Response.json(record);
    }
    assert.equal(path, 'deployments/1/statuses');
    if (!opts.body) return Response.json(states.slice(-1));
    const status = JSON.parse(opts.body);
    if (statusFail === status.state) throw Error('write failed');
    states.push(status);
    return Response.json(status);
  };
  return { calls, states, identity, run: (input = env) => announce(input, notes, send, identity.store) };
}

test('uses only this release, two complete highlights and the three public destinations', () => {
  const post = announcement(notes, tag);
  assert.equal(
    post,
    'Oya Browser v1.2.3\n\n• Faster tabs.\n• New theme.\n\nhttps://oyabrowser.com\nDevs, join Discord https://discord.gg/wqSeXJPygn\nGitHub https://github.com/oya-browser/oya-browser/releases/tag/v1.2.3',
  );
  assert.throws(() => announcement(notes, 'v9.9.9'));
  assert.match(announcement('## [1.2.3]\n', tag), /Maintenance and fixes/);
  assert.ok(readFileSync(new URL('../ui/src/app/_home/content.ts', import.meta.url), 'utf8').includes(DISCORD));
});

test('long Unicode, Markdown, links and mentions cannot displace the release destinations', () => {
  const text = announcement(
    '## [1.2.3]\n- @someone example.com https://example.net/ ' + '開発 🛠️ '.repeat(80) + '。\n- Faster startup.',
    tag,
  );
  assert.ok(text.includes(HOME) && text.includes(DISCORD) && text.endsWith('/' + tag));
  assert.equal(text.split('\n\n')[1], 'Faster startup.');
  assert.doesNotMatch(text, /someone|example|…|�/);
  assert.equal(text.match(/https:\/\//g).length, 3);
  assert.ok(Buffer.byteLength(text.replace(/https:\/\/\S+/g, '')) + LINK_WEIGHT * 3 <= LIMIT);
});

test('the published v1.0.386 notes yield a complete fix instead of cutting the opening sentence', () => {
  const history = readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8');
  assert.equal(
    announcement(history, 'v1.0.386'),
    [
      'Oya Browser v1.0.386',
      '',
      'The desktop app no longer loses its sign-in, bookmarks, history and settings when a save is interrupted.',
      '',
      'https://oyabrowser.com',
      'Devs, join Discord https://discord.gg/wqSeXJPygn',
      'GitHub https://github.com/oya-browser/oya-browser/releases/tag/v1.0.386',
    ].join('\n'),
  );
  const discord = discordMessage(history, 'v1.0.386');
  assert.match(
    discord,
    /• Hosted assistants .*when the first will not open\.\n• Local agent reports .*browser errors\./,
  );
});

test('a later complete sentence can fill the second slot without displacing the first', () => {
  const input =
    '## [1.2.3]\n- Tabs reopen.\n- ' + 'Long text '.repeat(14) + 'fits alone.\n- Tabs reopen.\n- Search is faster.';
  assert.equal(announcement(input, tag).split('\n\n')[1], '• Tabs reopen.\n• Search is faster.');
});

test('a malformed or stripped bullet cannot leave a sentence fragment in the post', () => {
  const input =
    '## [1.2.3]\n- This is unfinished\n- The result when the…\n- Visit example.com for details.\n- @someone added support.\n- Downloads resume.';
  assert.equal(announcement(input, tag).split('\n\n')[1], 'Downloads resume.');
});

test('abbreviations stay with the names they introduce, even before a later highlight', () => {
  for (const name of ['U.S. English', 'St. Louis', 'Dr. Smith', 'Ref. Number', 'files incl. PDFs']) {
    const first = 'The browser now recognizes ' + name + '.';
    const input = '## [1.2.3]\n### Fixed\n- ' + first + ' More detail.\n- Downloads resume.';
    assert.equal(announcement(input, tag).split('\n\n')[1], '• ' + first + '\n• Downloads resume.');
  }
});

test('a highlight that only fits if cut at an abbreviation is skipped', () => {
  const input = '## [1.2.3]\n- Search St. Louis ' + 'locations '.repeat(20) + 'again.\n- Downloads resume.';
  assert.equal(announcement(input, tag).split('\n\n')[1], 'Downloads resume.');
});

test('oversized notes describe only categories that actually have bullets', () => {
  const long = '## [1.2.3]\n### Added\n- ' + '大きい'.repeat(80) + '。\n### Fixed\n';
  assert.equal(announcement(long, tag).split('\n\n')[1], 'Explore the new features in this release.');
  assert.equal(announcement(long + '- ' + 'x'.repeat(300) + '.', tag).split('\n\n')[1], 'New features and bug fixes.');
});

test('all recorded releases fit the X budget with three links and no ellipses', () => {
  const history = readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8');
  for (const [, version] of history.matchAll(/^## \[(\d+\.\d+\.\d+)\]/gm)) {
    const post = announcement(history, 'v' + version);
    assert.doesNotMatch(post, /…|\.{3}|�/, version);
    assert.equal(post.match(/https:\/\//g)?.length, 3, version);
    assert.ok(Buffer.byteLength(post.replace(/https:\/\/\S+/g, '')) + LINK_WEIGHT * 3 <= LIMIT, version);
  }
});

test('queues all releases after successful production pushes only and never gates deploy', () => {
  const flow = readFileSync(new URL('../.github/workflows/deploy-prod.yaml', import.meta.url), 'utf8');
  const job = flow.split('\n  announce-x:\n')[1].split('\n  publish-npm:')[0];
  const expr = job.match(/if: \$\{\{ (.*) \}\}/)[1];
  const run = (event_name = 'push', result = 'success', stopped = false, ref = env.GITHUB_REF) =>
    runInNewContext(expr, {
      cancelled: () => stopped,
      needs: { deploy: { result } },
      github: { event_name, ref, repository: env.GITHUB_REPOSITORY },
      startsWith: (x, y) => x.startsWith(y),
    });
  assert.ok(run());
  assert.ok(
    !run('workflow_dispatch') &&
      !run('push', 'failure') &&
      !run('push', 'success', true) &&
      !run('push', 'success', false, 'refs/heads/main'),
  );
  assert.match(job, /needs: deploy/);
  assert.match(job, /continue-on-error: true/);
  assert.match(job, /group: announce-x-oyabrowser\s+queue: max/);
  assert.match(job, /name: production\s+deployment: false/);
  assert.match(job, /id-token: write/);
  assert.match(job, /get-gke-credentials@[a-f0-9]{40}/);
  assert.match(job, /cancel-in-progress: false/);
  assert.match(job, /deployments: write/);
  assert.doesNotMatch(job, /contents: write|npm install/);
  for (const key of CREDENTIALS) assert.ok(job.includes('secrets.' + key + ' '));
});

test('missing secrets, forks, bad tags, drafts and prereleases never reach X', async () => {
  const noSend = () => assert.fail('unexpected request');
  assert.match((await fixture().run({ ...env, X_REFRESH_TOKEN: '' })).warning, /credential storage/);
  for (const key of ['X_CLIENT_ID', 'X_CLIENT_SECRET'])
    assert.match((await announce({ ...env, [key]: '' }, notes, noSend)).warning, /Configure the release app/);
  for (const fields of [
    { GITHUB_EVENT_NAME: 'workflow_dispatch' },
    { GITHUB_REPOSITORY: 'fork/oya-browser' },
    { GITHUB_REF_NAME: 'v1.0.3-beta', GITHUB_REF: 'refs/tags/v1.0.3-beta' },
  ])
    await announce({ ...env, ...fields }, notes, noSend);
  for (const fields of [{ draft: true }, { prerelease: true }, { published_at: null }, { tag_name: 'v1.0.1' }]) {
    const f = fixture(accepted, { ...release, ...fields });
    assert.match((await f.run()).warning, /published/);
    assert.equal(f.calls.length, 0);
  }
});

test('preserves command names and code references in real release highlights', () => {
  const history = readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8');
  assert.equal(
    announcement(history, 'v1.0.364').split('\n\n')[1],
    "OYA_AGENT_OPENING_READ=1 reads the page before the model's first turn, so a run does not spend a model call asking for it.",
  );
  assert.match(announcement(history, 'v1.0.300'), /browser_eval.*window\.lastError/);
});

test('rerunning a moved release tag cannot reserve or announce stale notes', async () => {
  const f = fixture(accepted, release, '', 'c'.repeat(40));
  assert.match((await f.run()).warning, /no longer matches/);
  assert.deepEqual(f.states, []);
  assert.equal(f.calls.length, 0);
});

test('renews access once, sends one JSON request, persists its URL and skips a successful rerun', async () => {
  const f = fixture();
  assert.equal((await f.run()).message, '[Posted ' + tag + ' on X.](https://x.com/i/status/12345)');
  assert.match((await f.run()).message, /Already announced/);
  assert.equal(f.calls.length, 1);
  assert.deepEqual(
    f.states.map((x) => x.state),
    ['pending', 'success'],
  );
  const [{ headers, body }] = f.calls;
  assert.equal(JSON.parse(body).text, announcement(notes, tag));
  assert.equal(headers['Idempotency-Key'], 'oya-browser-' + tag);
  assert.equal(headers.Authorization, 'Bearer test-access');
  assert.deepEqual(f.identity.used, [env.X_REFRESH_TOKEN]);
});

test('retries only confirmed rejections, without leaking error bodies', async () => {
  let first = true;
  const f = fixture(() => {
    if (!first) return accepted();
    first = false;
    return new Response('secret', { status: 403 });
  });
  const result = await f.run();
  assert.match(result.warning, /403/);
  assert.doesNotMatch(result.warning, /secret/);
  await f.run();
  assert.deepEqual(f.identity.used, [env.X_REFRESH_TOKEN, 'replacement-1']);
  assert.deepEqual(
    f.states.map((x) => x.state),
    ['pending', 'failure', 'pending', 'success'],
  );
});

test('lost replies, incomplete writes and invalid IDs cannot trigger a second post', async () => {
  for (const f of [
    fixture(() => {
      throw Error('private');
    }),
    fixture(() => new Response('unknown', { status: 500 })),
    fixture(() => Response.json({ data: { id: 'bad' } }, { status: 201 })),
    fixture(accepted, release, 'success'),
  ]) {
    assert.match((await f.run()).warning, /unconfirmed/);
    assert.match((await f.run()).warning, /unconfirmed/);
    assert.equal(f.calls.length, 1);
  }
  const noReservation = fixture(accepted, release, 'pending');
  await assert.rejects(noReservation.run());
  await noReservation.run();
  assert.equal(noReservation.calls.length, 0);
});

/** In-memory Kubernetes compare-and-swap with failures before and after a successful exchange. */
function rotation() {
  const used = [];
  let row;
  const identity = { used, saved: false, fail: '', reply: undefined };
  const run = (cmd, args, options) => {
    assert.equal(cmd, 'kubectl');
    assert.equal(args[1], 'test');
    assert.deepEqual(Object.keys(options.env), ['PATH', 'KUBECONFIG']);
    assert.doesNotMatch(args.join(' '), /replacement|fixture/);
    if (identity.fail === 'read') return { status: 1, stderr: 'sensitive' };
    if (args[2] === 'get') {
      assert.ok(args.includes(SECRET_NAME) && args.includes('--ignore-not-found'));
      return { status: 0, stdout: row ? JSON.stringify(row) : '' };
    }
    const { metadata, stringData, kind } = JSON.parse(options.input);
    assert.equal(metadata.name, SECRET_NAME);
    if (args[2] !== (row ? 'replace' : 'create') || metadata.resourceVersion !== row?.metadata.resourceVersion)
      return { status: 1, stderr: 'Conflict' };
    if (identity.fail === stringData.state) return { status: 1, stderr: 'sensitive' };
    metadata.resourceVersion = String(Number(metadata.resourceVersion || 0) + 1);
    const data = Object.fromEntries(Object.entries(stringData).map(([k, v]) => [k, Buffer.from(v).toString('base64')]));
    row = { metadata, data, kind };
    identity.saved = stringData.state === 'ready';
    return { status: 0, stdout: JSON.stringify(row) };
  };
  identity.loseSecret = () => {
    row = undefined;
  };
  identity.store = tokenStore('test', run);
  identity.exchange = (opts) => {
    assert.equal(opts.method, 'POST');
    assert.equal(
      opts.headers.Authorization,
      'Basic ' + Buffer.from(env.X_CLIENT_ID + ':' + env.X_CLIENT_SECRET).toString('base64'),
    );
    assert.equal(opts.body.get('grant_type'), 'refresh_token');
    used.push(opts.body.get('refresh_token'));
    if (identity.reply) return identity.reply();
    return Response.json({
      token_type: 'bearer',
      access_token: 'test-access',
      refresh_token: 'replacement-' + used.length,
    });
  };
  return identity;
}

test('a competing claim or a stale writer cannot replace a newer grant', () => {
  const { store } = rotation();
  const other = store.read('seed');
  const a = store.read('seed').lock();
  assert.throws(other.lock, /unavailable/);
  assert.throws(() => store.read('seed'), /incomplete/);
  a('next');
  const current = store.read('seed');
  assert.equal(current.refresh, 'next');
  const b = current.lock();
  assert.throws(() => a('stale'));
  b('latest');
  assert.equal(store.read('seed').refresh, 'latest');
});

test('failed reads, claims and writes prevent the post and never disclose storage output', async () => {
  for (const fail of ['read', 'rotating', 'ready']) {
    const f = fixture();
    f.identity.fail = fail;
    const warning = (await f.run()).warning;
    assert.match(warning, /credential storage/);
    assert.doesNotMatch(warning, /sensitive|replacement|fixture/);
    assert.deepEqual(f.calls, []);
    assert.deepEqual(f.states, []);
    assert.equal(f.identity.used.length, fail === 'ready' ? 1 : 0);
    if (fail === 'ready') {
      f.identity.fail = '';
      assert.match((await f.run()).warning, /credential storage/);
      assert.equal(f.identity.used.length, 1);
    }
  }
});

test('revoked, lost and malformed renewals never repeat a spent token', async () => {
  for (const reply of [
    () => new Response('sensitive', { status: 401 }),
    () => {
      throw Error('sensitive');
    },
    () => Response.json({ token_type: 'bearer', access_token: 'sensitive' }),
    () => Response.json({ token_type: 'bearer', access_token: 'sensitive', refresh_token: env.X_REFRESH_TOKEN }),
  ]) {
    const f = fixture();
    f.identity.reply = reply;
    const warning = (await f.run()).warning;
    assert.match(warning, /Reauthorize|credential storage/);
    assert.doesNotMatch(warning, /sensitive|fixture/);
    assert.match((await f.run()).warning, /credential storage/);
    assert.equal(f.identity.used.length, 1);
    assert.deepEqual(f.calls, []);
    assert.deepEqual(f.states, []);
  }
});

test('losing the cluster Secret cannot replay the original grant and a fresh grant restores service', async () => {
  const f = fixture(() => new Response(null, { status: 429 }));
  assert.match((await f.run()).warning, /429/);
  f.identity.loseSecret();
  assert.match((await f.run()).warning, /credential storage/);
  assert.deepEqual(f.identity.used, [env.X_REFRESH_TOKEN]);
  f.identity.loseSecret();
  assert.match((await f.run({ ...env, X_REFRESH_TOKEN: 'fresh-grant' })).warning, /429/);
  assert.deepEqual(f.identity.used, [env.X_REFRESH_TOKEN, 'fresh-grant']);
});

test('an active rotated token does not depend on the original Actions seed', async () => {
  const f = fixture(() => new Response(null, { status: 429 }));
  await f.run();
  assert.match((await f.run({ ...env, X_REFRESH_TOKEN: '' })).warning, /429/);
  assert.deepEqual(f.identity.used, [env.X_REFRESH_TOKEN, 'replacement-1']);
});

test('a transient first-use history failure leaves the grant available for the next run', async () => {
  const f = fixture();
  f.identity.fail = 'history';
  assert.match((await f.run()).warning, /credential storage/);
  assert.deepEqual(f.identity.used, []);
  f.identity.fail = '';
  assert.match((await f.run()).message, /Posted/);
  assert.equal(f.calls.length, 1);
  assert.deepEqual(f.identity.used, [env.X_REFRESH_TOKEN]);
});
