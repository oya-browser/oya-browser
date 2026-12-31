/** The desktop workflow may sign only a verified production tag and clean main-branch commit. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const verify = require('../../../build/verify-release-ref.cjs');
const { version } = require('../../../package.json');
const sha = '1'.repeat(40);
const repo = 'oya-browser/oya-browser';
const tag = 'v' + version;
const release = {
  GITHUB_EVENT_NAME: 'workflow_dispatch',
  GITHUB_REPOSITORY: repo,
  GITHUB_REF: 'refs/tags/' + tag,
  GITHUB_SHA: sha,
  OYA_RELEASE_SHA: sha,
  OYA_PRODUCTION_RUN: '101',
};
const parent = {
  repository: { full_name: repo },
  head_repository: { full_name: repo },
  event: 'push',
  path: '.github/workflows/deploy-prod.yaml',
  head_branch: tag,
  head_sha: sha,
  run_attempt: 2,
};
const deploy = { name: 'Deploy to GKE (prod)', conclusion: 'success' };

/** A fake GitHub API and git executable with no filesystem or credential access. */
function execute({ run = {}, job = {}, commit = sha, fail = '', calls = [] } = {}) {
  return (command, args) => {
    calls.push([command, ...args]);
    if (command === 'gh' && args[1].endsWith('/101')) return JSON.stringify({ ...parent, ...run });
    if (command === 'gh' && args[1].endsWith('/101/attempts/2/jobs?per_page=100'))
      return JSON.stringify({ jobs: [{ ...deploy, ...job }] });
    assert.equal(command, 'git');
    if (args[0] === fail) throw Error('Git unavailable');
    if (args[0] === 'rev-parse') return commit + '\n';
  };
}

test('the production attempt, annotated tag, checkout and main ancestry are required before signing', () => {
  const calls = [];
  verify(release, execute({ calls }));
  assert.equal(calls[2].at(-1), 'HEAD');
  assert.equal(calls[3].at(-1), release.GITHUB_REF + '^{commit}');
  assert.deepEqual(calls.at(-1), ['git', 'merge-base', '--is-ancestor', sha, 'refs/remotes/origin/main']);
});

for (const metadata of [
  { GITHUB_EVENT_NAME: 'pull_request' },
  { GITHUB_EVENT_NAME: 'push' },
  { GITHUB_REF: 'refs/heads/main' },
  { GITHUB_REF: 'refs/tags/unrelated' },
  { GITHUB_REPOSITORY: 'another/repo' },
  { GITHUB_REF: 'refs/tags/v1.2.3/other' },
  { GITHUB_SHA: 'main; arbitrary command' },
  { OYA_RELEASE_SHA: '2'.repeat(40) },
  { OYA_PRODUCTION_RUN: '../1' },
]) {
  test('refuse invalid event metadata ' + JSON.stringify(metadata), () => {
    const calls = [];
    assert.throws(() => verify({ ...release, ...metadata }, execute({ calls })));
    assert.equal(calls.length, 0);
  });
}

for (const forged of [
  { run: { path: 'other.yaml' } },
  { run: { repository: { full_name: 'other/repo' } } },
  { run: { head_repository: { full_name: 'fork/repo' } } },
  { run: { event: 'workflow_dispatch' } },
  { run: { head_sha: '2'.repeat(40) } },
  { run: { head_branch: 'another-tag' } },
  { run: { conclusion: 'cancelled' } },
  { job: { name: 'Build Windows installer' } },
  { job: { conclusion: 'failure' } },
  { job: { conclusion: 'skipped' } },
  { job: { conclusion: null } },
  { commit: '2'.repeat(40) },
  { fail: 'fetch' },
  { fail: 'merge-base' },
]) {
  test('refuse unverified deployment ' + JSON.stringify(forged), () => {
    assert.throws(() => verify(release, execute(forged)));
  });
}
