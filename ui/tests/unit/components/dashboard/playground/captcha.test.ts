/** Test both executable forms with the installed SDK and one network-free demo fixture. */
import { spawnSync } from 'node:child_process';
import { afterEach, expect, it, vi } from 'vitest';
import { CAPTCHA_DEMO_LIMITS } from '@/components/dashboard/playground/constants';
import { CloudSession } from '@/components/dashboard/playground/cloud-session';
import { EXAMPLE_SOURCES } from '@/components/dashboard/playground/examples';
import { standaloneExample } from '@/components/dashboard/playground/standalone';
import { captchaFixture } from './captcha-fixture.mjs';

const name = 'Solve a CAPTCHA';
const source = EXAMPLE_SOURCES[name];
const success = 'Google accepted the demo submission.';
const waiting = 'Waiting for Google to confirm…';
const solving = 'Solving the demo CAPTCHA…';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

/** Observe the actual session lifecycle and cancel during the solve when requested. */
async function play(mode: string) {
  const events: string[] = [];
  const owner = new CloudSession('demo-test', 'test-key');
  const observe = (event: string) => {
    events.push(event);
    if (event === 'solve' && mode === 'interrupt') owner.cancel();
  };
  vi.stubGlobal('fetch', captchaFixture(mode, observe));
  vi.useFakeTimers();
  const pending = owner.play(source, name);
  await vi.runAllTimersAsync();
  await pending;
  return { events, ...owner.state };
}

/** Execute the exported module in an isolated process, advancing only the demo's polling timer. */
function copy(mode: string) {
  const stub = `const timer = globalThis.setTimeout;
  globalThis.setTimeout = (f, ms, ...args) => timer(f, ms === ${CAPTCHA_DEMO_LIMITS.intervalMs} ? 0 : ms, ...args);
  globalThis.fetch = (${captchaFixture})(process.env.MODE, event => {
    console.log(event);
    if (event === 'starting' || (event === 'solve' && process.env.MODE === 'interrupt')) process.emit('SIGINT');
  });`;
  const preload = 'data:text/javascript,' + encodeURIComponent(stub);
  return spawnSync(process.execPath, ['--input-type=module', '--import', preload, '-'], {
    env: { OYA_API_KEY: 'test-key', MODE: mode, NODE_ENV: 'test' },
    input: standaloneExample(source, 'https://example.test'),
    encoding: 'utf8',
    timeout: 5000,
  });
}

it('exports the same numeric limits as Play in the original single-line helper', () => {
  const lines = standaloneExample(source, 'https://example.test').split('\n');
  const helpers = lines.filter((line) => line.includes('const captchaDemo ='));
  expect(helpers).toHaveLength(1);
  expect(helpers[0].split(JSON.stringify(CAPTCHA_DEMO_LIMITS))).toEqual([
    'const captchaDemo = { verify: () => verifyCaptchaDemo(session, taskSignal, console.log, ',
    ') };',
  ]);
});

it('submits the current button once and waits past a stale page and an iframe verdict', async () => {
  const run = await play('delayed');
  expect(run.error).toBe('');
  expect(run.events).toEqual(['solve', 'click 7', 'read', 'read', 'closed']);
  expect(run.output.trim().split('\n')).toEqual([solving, waiting, success]);
  expect(run.closed).toBe(true);
  const file = copy('delayed');
  expect([file.stderr, file.status]).toEqual(['', 0]);
  expect(file.stdout.trim().split('\n')).toEqual([
    solving,
    'solve',
    'click 7',
    waiting,
    'read',
    'read',
    success,
    'closed',
  ]);
});

it.each([
  ['missing', 'didn’t show a CAPTCHA', 1, 0],
  ['failed', 'Couldn’t solve', 1, 0],
  ['unavailable', 'Couldn’t solve', 1, 0],
  ['switch', 'page changed', 1, 0],
  ['redirect', 'page changed', 1, 0],
  ['different-document', 'page changed', 1, 0],
  ['frame', 'page changed', 0, 0],
  ['same-origin-frame', 'page changed', 0, 0],
  ['late-frame', 'page changed', 1, 0],
  ['missing-row', 'page changed', 0, 0],
  ['stale', 'page changed', 0, 0],
  ['disabled', 'page changed', 0, 0],
  ['duplicate', 'page changed', 0, 0],
  ['rejected', 'Google rejected', 1, 1],
  ['lost-click', 'Couldn’t confirm', 1, 1],
  ['timeout', 'Couldn’t confirm', 1, 1],
] as const)('stops safely and closes both browsers on %s', async (mode, detail, solves, clicks) => {
  const run = await play(mode);
  const file = copy(mode);
  expect(run.error).toContain(detail);
  expect(run.closed).toBe(true);
  expect(file.status).toBe(1);
  expect(file.stderr).toContain(detail);
  for (const transcript of [run.events.join('\n'), file.stdout]) {
    expect(transcript.trim().endsWith('closed')).toBe(true);
    expect(transcript.match(/^solve$/gm) ?? []).toHaveLength(solves);
    expect(transcript.match(/^click 7$/gm) ?? []).toHaveLength(clicks);
    if (mode === 'timeout') expect(transcript.match(/^read$/gm)).toHaveLength(CAPTCHA_DEMO_LIMITS.attempts);
  }
  const all = [run.error, run.output, file.stderr, file.stdout].join('\n');
  expect(all).not.toMatch(/private|test-key/);
  expect(all).not.toContain(success);
});

it('Stop and Ctrl+C abort the solver before cleanup without submitting a late answer', async () => {
  const run = await play('interrupt');
  expect(run.stopped).toBe(true);
  expect(run.events).toEqual(['solve', 'aborted', 'closed']);
  expect(run.output.trim()).toBe(solving);
  const file = copy('interrupt');
  expect(file.status).toBe(1);
  expect(file.stderr).toContain('Stopped.');
  expect(file.stdout.trim().split('\n')).toEqual([solving, 'solve', 'aborted', 'closed']);
});

it('collects an in-flight launch receipt after Ctrl+C and closes without solving', () => {
  const file = copy('late-start');
  expect(file.status).toBe(1);
  expect(file.stderr).toContain('Stopped.');
  expect(file.stdout.trim().split('\n')).toEqual(['starting', 'closed']);
});

it('never retries a refused launch after Ctrl+C', () => {
  const file = copy('late-refusal');
  expect(file.status).toBe(1);
  expect(file.stderr).toContain('Stopped.');
  expect(file.stdout.trim()).toBe('starting');
});

it('retains the first uncertain launch when the recovery request is rate limited', () => {
  const file = copy('retry-refusal');
  expect(file.status).toBe(1);
  expect(file.stderr).toContain('Too many browsers');
  expect(file.stdout.trim().split('\n')).toEqual(['attempt', 'attempt', 'lookup', 'closed']);
});

it('uses only the existing matching session after Ctrl+C and a lost reply', () => {
  const file = copy('lost-launch');
  expect(file.status).toBe(1);
  expect(file.stderr).toContain('Stopped.');
  expect(file.stdout.trim().split('\n')).toEqual(['starting', 'lookup', 'closed']);
});

it('reports an uncertain launch rather than closing a different profile after Ctrl+C', () => {
  const file = copy('unknown-launch');
  expect(file.status).toBe(1);
  expect(file.stderr).toContain('Could not confirm browser startup');
  expect(file.stdout.trim().split('\n')).toEqual(['starting', 'lookup']);
});

it.each([
  'await captchaDemo.verify("https://example.test");',
  'const result = await captchaDemo.verify();',
  source + '\nawait captchaDemo.verify();',
  'await browser.goto("https://example.test");\n' + source,
])('rejects a draft that tries to change or repeat the demo before allocating', async (draft) => {
  const network = vi.fn();
  vi.stubGlobal('fetch', network);
  const owner = new CloudSession('demo-test', 'test-key');
  await owner.play(draft, name);
  expect(network).not.toHaveBeenCalled();
  expect(owner.state.error).toMatch(/on its own|arguments/);
  expect(() => standaloneExample(draft, 'https://example.test')).toThrow(/on its own|arguments/);
});
