/** Restrict desktop signing to the exact stable tag and commit that passed the production rollout. */
const { execFileSync } = require('node:child_process');
const { version } = require('../package.json');

/** GitHub API reads are scoped to this repository and cannot be redirected by dispatch inputs. */
const REPOSITORY = 'oya-browser/oya-browser';
/** Allow enough time for a single metadata request without blocking the signing queue. */
const TIMEOUT = 30000;

/** Fetch only trusted run metadata, never code or artifacts from the triggering workflow. */
function metadata(execute, path) {
  const endpoint = 'repos/' + REPOSITORY + '/actions/runs/' + path;
  return JSON.parse(execute('gh', ['api', endpoint], { encoding: 'utf8', timeout: TIMEOUT }));
}

/** A manual dispatch must prove it refers to a real tag push whose deployment job succeeded. */
function verifyDeployment(env, execute) {
  const id = env.OYA_PRODUCTION_RUN;
  if (!/^[1-9]\d*$/.test(id) || env.OYA_RELEASE_SHA !== env.GITHUB_SHA) throw Error('Invalid production receipt.');
  const run = metadata(execute, id);
  if (!matchesPush(run, env)) throw Error('The production run does not match this tag and commit.');
  const { jobs } = metadata(execute, id + '/attempts/' + run.run_attempt + '/jobs?per_page=100');
  const deployed = jobs.some((job) => job.name === 'Deploy to GKE (prod)' && job.conclusion === 'success');
  if (!deployed) throw Error('The production rollout has not succeeded.');
}

/** Require the original deployment workflow, including on a retry after a partial release. */
function matchesPush(run, env) {
  return (
    run.repository?.full_name === REPOSITORY &&
    run.head_repository?.full_name === REPOSITORY &&
    run.path === '.github/workflows/deploy-prod.yaml' &&
    run.event === 'push' &&
    run.head_sha === env.GITHUB_SHA &&
    'refs/tags/' + run.head_branch === env.GITHUB_REF &&
    run.conclusion !== 'cancelled' &&
    Number.isSafeInteger(run.run_attempt)
  );
}

/** An annotated tag, working tree and deployed commit must all agree before access to signing secrets. */
function verifyCheckout(env, execute) {
  for (const ref of ['HEAD', env.GITHUB_REF + '^{commit}']) {
    const sha = execute('git', ['rev-parse', '--verify', ref], { encoding: 'utf8' }).trim();
    if (sha !== env.GITHUB_SHA) throw Error('Desktop checkout does not match the deployment.');
  }
  if (env.GITHUB_REF !== 'refs/tags/v' + version) throw Error('Desktop package version differs from release tag.');
}

/** Fail closed for untrusted dispatches, malformed tags and commits outside main. */
function verifyReleaseRef(env = process.env, execute = execFileSync) {
  if (env.GITHUB_EVENT_NAME !== 'workflow_dispatch' || env.GITHUB_REPOSITORY !== REPOSITORY)
    throw Error('Desktop signing requires an official production release.');
  if (!/^refs\/tags\/v\d+\.\d+\.\d+$/.test(env.GITHUB_REF) || !/^[a-f0-9]{40}$/.test(env.GITHUB_SHA))
    throw Error('Desktop signing requires a stable tag and immutable commit SHA.');
  verifyDeployment(env, execute);
  verifyCheckout(env, execute);
  verifyAncestry(env.GITHUB_SHA, execute);
}

/** Failure to read main or establish ancestry refuses signing instead of trusting the tag name. */
function verifyAncestry(sha, execute) {
  try {
    execute('git', ['fetch', '--no-tags', 'origin', '+refs/heads/main:refs/remotes/origin/main'], {
      stdio: 'pipe',
      timeout: TIMEOUT,
    });
    execute('git', ['merge-base', '--is-ancestor', sha, 'refs/remotes/origin/main'], { stdio: 'pipe' });
  } catch {
    throw Error('Cannot verify the release commit belongs to main. Refusing desktop signing.');
  }
}
module.exports = verifyReleaseRef;
if (require.main === module) verifyReleaseRef();
