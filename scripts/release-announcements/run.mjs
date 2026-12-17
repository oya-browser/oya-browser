/** Shared release gates and operator feedback for independent production announcements. */
import { appendFileSync, readFileSync } from 'node:fs';

/** Match stable version tags only, including on re-runs. */
const TAG = /^v(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/;

/** Only the official production push can post. No dry-run, PR or manual deployment paths. */
export function eligible(env) {
  return (
    env.GITHUB_REPOSITORY === 'oya-browser/oya-browser' &&
    env.GITHUB_EVENT_NAME === 'push' &&
    TAG.test(env.GITHUB_REF_NAME) &&
    env.GITHUB_REF === 'refs/tags/' + env.GITHUB_REF_NAME &&
    /^[a-f0-9]{40}$/.test(env.GITHUB_SHA)
  );
}

/** Write an operator-visible warning while keeping package publication and the updater independent. */
export async function run(announce, destination) {
  const markdown = readFileSync(new URL('../../CHANGELOG.md', import.meta.url), 'utf8');
  const { message, warning } = await announce(process.env, markdown, fetch);
  const line = message ?? 'Production deployed. ' + warning;
  if (warning) console.warn('::warning title=' + destination + ' announcement::' + line);
  const guide = '[Release guide](https://github.com/oya-browser/oya-browser/blob/main/docs/release-announcements.md)';
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, line + ' ' + guide + '\n');
  if (warning) process.exitCode = 1;
}
