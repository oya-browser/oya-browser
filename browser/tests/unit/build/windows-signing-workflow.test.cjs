/** Signing authorization and publication stay ordered behind protected environments, approved refs and signature verification. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const yaml = require('js-yaml');
const { REQUIRED_ENVIRONMENT } = require('../../../build/windows-signing-constants.cjs');
/** Parse real workflow documents instead of matching formatting-sensitive snippets. */
function document(relative) {
  return yaml.load(fs.readFileSync(path.resolve(__dirname, '../../../../', relative), 'utf8'));
}
/** The local authentication action has the same entry in release and preflight jobs. */
const signingAction = './.github/actions/windows-signing';

test('desktop signing and publication are isolated behind a successful production tag', () => {
  const desktop = document('.github/workflows/release-desktop.yaml');
  const prod = document('.github/workflows/deploy-prod.yaml').jobs;
  assert.equal(prod['build-image'].needs, 'ci');
  assert.equal(prod['build-windows'], undefined);
  assert.equal(prod['build-mac'], undefined);
  assert.ok(!prod.notify.needs.some((name) => ['build-windows', 'build-mac', 'request-desktop'].includes(name)));
  const trigger = prod['request-desktop'];
  assert.equal(trigger.needs, 'deploy');
  assert.ok(trigger.if.includes("github.event_name == 'push' && startsWith(github.ref, 'refs/tags/v')"));
  assert.ok(trigger.if.includes("needs.deploy.result == 'success'"));
  assert.deepEqual(trigger.permissions, { actions: 'write' });
  assert.equal(trigger['continue-on-error'], true);
  assert.match(trigger.steps[0].run, /--ref "\$GITHUB_REF_NAME"/);
  assert.match(trigger.steps[0].run, /revision=\$GITHUB_SHA.*production_run=\$GITHUB_RUN_ID/);
  assert.deepEqual(Object.keys(desktop.on), ['workflow_dispatch']);
  const gate = desktop.jobs['desktop-changes'];
  assert.deepEqual(gate.permissions, { actions: 'read', contents: 'read' });
  assert.ok(gate.steps.some((step) => step.run === 'node browser/build/verify-release-ref.cjs'));
  for (const platform of ['windows', 'mac']) {
    const sign = desktop.jobs['build-' + platform];
    assert.equal(sign.needs, 'desktop-changes');
    assert.equal(sign.if, 'needs.desktop-changes.outputs.' + platform + " == 'true'");
    assert.equal(sign.permissions.contents, 'read');
  }
  const publish = desktop.jobs.publish;
  assert.deepEqual(publish.needs, ['desktop-changes', 'build-mac', 'build-windows']);
  assert.ok(publish.if.includes("needs.build-mac.result == 'success' || needs.build-windows.result == 'success'"));
  assert.equal(publish.environment.name, 'production');
  assert.equal(publish.steps.at(-1).run, 'node k8s/desktop/publish.mjs');
});

test('both server build paths take the live bundles before falling back to a prior image', () => {
  const jobs = document('.github/workflows/deploy-prod.yaml').jobs;
  for (const key of ['build-image', 'server-only']) {
    const step = jobs[key].steps.find((item) => item.run?.includes('node k8s/desktop/carry.mjs'));
    assert.match(
      step.run,
      /if ! node k8s\/desktop\/carry\.mjs; then[\s\S]*docker cp[\s\S]*node k8s\/desktop\/carry\.mjs "/,
    );
  }
});

test('Windows signing retains its protected environment and authenticates before the build', () => {
  const job = document('.github/workflows/release-desktop.yaml').jobs['build-windows'];
  assert.equal(job.environment, 'windows-signing');
  assert.equal(job.permissions['id-token'], 'write');
  const authenticate = job.steps.findIndex((step) => step.uses === signingAction);
  const build = job.steps.findIndex((step) => step.run?.includes('npm run dist:win'));
  assert.ok(authenticate >= 0 && authenticate < build);
  assert.match(job.steps[build].run, /--config build\/windows-signing\.cjs/);
  for (const name of REQUIRED_ENVIRONMENT) assert.equal(job.env[name], '${{ vars.' + name + ' }}');
});

test('all packaged and installed signature checks happen before release upload', () => {
  const job = document('.github/workflows/release-desktop.yaml').jobs['build-windows'];
  const verify = job.steps.findIndex((step) => step.name === 'Verify packaged and installed Windows signatures');
  const upload = job.steps.findIndex((step) => step.name === 'Stage signed desktop files');
  assert.ok(verify >= 0 && verify < upload);
  assert.match(job.steps[verify].run, /-Files @\(\$installer, \$packaged\)/);
  assert.match(job.steps[verify].run, /-Files @\(\(Join-Path \$destination 'Oya Browser.exe'\)\)/);
  assert.match(job.steps[verify].run, /-ExpectedSubject \$env:WINDOWS_SIGNER_SUBJECT/);
});

test('preflight is restricted to main, needs offline Windows checks and cannot publish artifacts', () => {
  const workflow = document('.github/workflows/windows-signing-preflight.yaml');
  const native = workflow.jobs['native-checks'];
  const job = workflow.jobs['signing-configuration'];
  assert.equal(job.if, "github.ref == 'refs/heads/main'");
  assert.equal(job.needs, 'native-checks');
  assert.equal(job.environment, 'windows-signing');
  assert.deepEqual(job.permissions, { contents: 'read', 'id-token': 'write' });
  assert.deepEqual(native.permissions, { contents: 'read' });
  assert.equal(native.environment, undefined);
  assert.ok(
    job.steps.findIndex((step) => step.uses === signingAction) <
      job.steps.findIndex((step) => step.run?.includes('preflight-windows-signing.ps1')),
  );
  for (const name of REQUIRED_ENVIRONMENT) assert.equal(job.env[name], '${{ vars.' + name + ' }}');
  assert.equal(
    job.steps.some((step) => /upload|publish/.test(step.uses || step.run || '')),
    false,
  );
});

test('Azure authentication uses a pinned action and profile-scoped tenant login without a credential secret', () => {
  const action = document('.github/actions/windows-signing/action.yml');
  const [validate, authenticate] = action.runs.steps;
  assert.match(validate.run, /windows-signing\.cjs/);
  assert.match(authenticate.uses, /^azure\/login@[a-f0-9]{40}$/);
  assert.equal(authenticate.with.audience, 'api://AzureADTokenExchange');
  assert.equal(authenticate.with['allow-no-subscriptions'], true);
  assert.equal(Object.hasOwn(authenticate.with, 'creds'), false);
  assert.equal(Object.hasOwn(authenticate.with, 'subscription-id'), false);
});
