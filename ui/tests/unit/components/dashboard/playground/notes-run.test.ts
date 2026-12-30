/** Exercise the selected Notes draft against the actual SDK, without external services. */
import { spawnSync } from 'node:child_process';
import { afterEach, expect, it, vi } from 'vitest';
import { CloudSession } from '@/components/dashboard/playground/cloud-session';
import { EXAMPLE_SOURCES } from '@/components/dashboard/playground/examples';
import { standaloneExample } from '@/components/dashboard/playground/standalone';
import { notesFixture } from './notes-fixture.mjs';

const name = 'Saved login with Notes';
const source = EXAMPLE_SOURCES[name];

afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

/** Run exactly the same file a user gets with Copy example. */
function copy(mode = '') {
  const js = `globalThis.fetch = (${notesFixture})(${JSON.stringify(mode)}, console.log);`;
  return spawnSync(
    process.execPath,
    ['--input-type=module', '--import', 'data:text/javascript,' + encodeURIComponent(js), '-'],
    {
      env: { OYA_API_KEY: 'unit-key', NODE_ENV: 'test' },
      input: standaloneExample(source, 'https://example.test'),
      encoding: 'utf8',
      timeout: 5000,
    },
  );
}

/** Capture lifecycle events without exposing the generated credentials. */
async function play(mode = '') {
  const calls: string[] = [];
  const owner = new CloudSession('test-slot', 'unit-key');
  vi.stubGlobal(
    'fetch',
    notesFixture(mode, (event: string) => {
      calls.push(event);
      if (mode === 'interrupt' && event.startsWith('started')) owner.cancel();
    }),
  );
  await owner.play(source, name);
  return { calls, ...owner.state };
}

it('verifies both logins and releases each separate browser before deleting its profile', async () => {
  const run = await play();
  expect(run.error).toBe('');
  expect(run.closed).toBe(true);
  expect(run.output).toContain('Found the original note');
  expect(run.output).toContain('deleted the temporary account');
  expect(run.output).not.toMatch(/example.com|unit-key|Q7p!/);
  expect(run.calls.filter((c) => c.includes(' '))).toEqual([
    'created p1',
    'started p1',
    'stopped p1',
    'removed p1',
    'created p2',
    'stored p2',
    'started p2',
    'stopped p2',
    'removed p2',
    'created p3',
    'stored p3',
    'started p3',
    'stopped p3',
    'removed p3',
  ]);
  expect(sessionStorage.getItem('test-slot')).toBeNull();
});

it('runs the exported module with the same site checks and cleanup', () => {
  const result = copy();
  expect([result.stderr, result.status]).toEqual(['', 0]);
  expect(result.stdout).toContain('Found the completed note by title.');
  expect(result.stdout).toContain('Closed all three browsers');
  expect(result.stdout).not.toMatch(/example.com|unit-key|Q7p!/);
});

it.each(['await browser.tabs();', 'await notes.savedLogin();', 'console.log("hi");'])(
  'refuses a mixed draft with %s before allocating',
  async (extra) => {
    const network = vi.fn();
    vi.stubGlobal('fetch', network);
    const owner = new CloudSession('test-slot', 'unit-key');
    await owner.play(source + '\n' + extra);
    expect(network).not.toHaveBeenCalled();
    expect(owner.state.error).toContain('on its own');
    expect(() => standaloneExample(source + '\n' + extra, 'https://example.test')).toThrow(/on its own/);
  },
);

it('refuses a nonempty cookie jar before starting a browser', async () => {
  const run = await play('dirty');
  expect(run.calls).toEqual(['created p1', 'removed p1']);
  expect(run.error).toContain('Start temporary browser');
});

it('never deletes an unverified account, even during cleanup', async () => {
  const run = await play('wrong');
  expect(run.error).toContain('First sign-in');
  expect(run.calls).not.toContain('delete-account');
  expect(run.output).toContain('Could not confirm temporary account removal');
  expect(run.calls.at(-1)).toBe('removed p2');
});

it('keeps the copied file from deleting a different account', () => {
  const result = copy('wrong');
  expect(result.status).toBe(1);
  expect(result.stdout).not.toContain('delete-account');
  expect(result.stdout).toContain('removed p2');
  expect(result.stdout).toContain('Could not confirm temporary account removal');
});

it('cleans a late start after Stop without submitting the registration', async () => {
  const run = await play('interrupt');
  expect(run.stopped).toBe(true);
  expect(run.calls).toEqual(['created p1', 'started p1', 'stopped p1', 'removed p1']);
});

it('reports profile cleanup separately and suppresses the raw transport error', async () => {
  const run = await play('profile');
  expect(run.output).toContain('Could not confirm temporary profile removal');
  expect(run.output + run.error).not.toContain('private');
});

it('verifies the resulting screen without repeating a successful but interrupted logout', async () => {
  const run = await play('lost-click');
  expect(run.calls.filter((c) => c === 'logout')).toHaveLength(1);
  expect(run.error).toBe('');
});

it('removes the temporary profile after both hosted and copied launch refusals', async () => {
  const run = await play('refused');
  expect(run.calls).toEqual(['created p1', 'removed p1']);
  const result = copy('refused');
  expect(result.status).toBe(1);
  expect(result.stdout).toContain('removed p1');
  expect(result.stdout).not.toMatch(/unconfirmed|Could not confirm/);
});

it('uses separate launches and independent credentials on each Play', async () => {
  const owner = new CloudSession('test-slot', 'unit-key');
  const starts = new Set<string>();
  const logins = new Set<string>();
  for (const attempt of ['first', 'second']) {
    const host = notesFixture(attempt, () => {});
    vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
      if (url.endsWith('/start')) starts.add(new Headers(init.headers).get('idempotency-key')!);
      if (url.endsWith('/credentials')) logins.add(JSON.parse(String(init.body)).username);
      return host(url, init);
    });
    await owner.play(source, name);
    expect(owner.state.error).toBe('');
  }
  expect(starts.size).toBe(6);
  expect(logins.size).toBe(2);
});
