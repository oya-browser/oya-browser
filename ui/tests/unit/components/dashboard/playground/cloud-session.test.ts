/** Verify one Play owns one allocation, one snapshot and confirmed cleanup. */
import { afterEach, expect, it, vi } from 'vitest';
import { CloudSession, cloudSlot } from '@/components/dashboard/playground/cloud-session';
import { stubFetch } from './profile-fetch';
import { executeScript } from '@/components/dashboard/playground/execute-script';
vi.mock('@/components/dashboard/playground/execute-script', () => ({ executeScript: vi.fn() }));

const source = 'console.log("one");';
const stopOk = () => Response.json({ ok: true, sandboxRemoved: true });

/** Trace allocation, commands and cleanup using the real SDK and an in-memory transport. */
function transport(stop = stopOk) {
  const nonces: string[] = [],
    stopped: string[] = [];
  stubFetch(async (url: string, init?: RequestInit) => {
    const path = new URL(String(url)).pathname;
    if (path.endsWith('/start')) {
      nonces.push(new Headers(init?.headers).get('idempotency-key')!);
      return Response.json({ id: 'owned-' + nonces.length, provider: 'oya-cloud', status: 'ready' });
    }
    if (path.endsWith('/stop')) {
      stopped.push(path);
      return stop();
    }
    return Response.json({ id: path.split('/').at(-1), provider: 'oya-cloud', state: 'cleanup_pending' });
  });
  return { nonces, stopped };
}

afterEach(() => {
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
  vi.useRealTimers();
});

it('deduplicates a double Play and starts a fresh browser on the next Play', async () => {
  const { nonces, stopped } = transport();
  const owner = new CloudSession('slot', 'key');
  vi.mocked(executeScript).mockImplementation(async (_input, _signal, print) => print('one'));
  await Promise.all([owner.play(source), owner.play(source)]);
  expect(owner.state).toMatchObject({ phase: 'finished', closed: true, output: 'one', error: '' });
  expect(executeScript).toHaveBeenCalledTimes(1);
  await owner.play(source);
  expect(new Set(nonces).size).toBe(2);
  expect(stopped).toEqual(['/api/control/sessions/owned-1/stop', '/api/control/sessions/owned-2/stop']);
  expect(sessionStorage.getItem('slot')).toBeNull();
});

it('rejects invalid source before allocating a cloud browser', async () => {
  const { nonces } = transport();
  const owner = new CloudSession('slot', 'key');
  await owner.play('console.log(window)');
  expect(nonces).toEqual([]);
  expect(owner.state.error).toContain('Line');
  expect(owner.state.closed).toBe(false);
});

it('retains partial output and execution errors while cleaning up', async () => {
  const { stopped } = transport();
  const owner = new CloudSession('slot', 'key');
  vi.mocked(executeScript).mockImplementation(async (_input, _signal, print) => {
    print('first');
    throw Error('Page unavailable');
  });
  await owner.play(source);
  expect(owner.state).toMatchObject({ closed: true, output: 'first', error: 'Page unavailable' });
  expect(stopped).toHaveLength(1);
});

it('cancels execution and stops the late accepted browser after the view leaves', async () => {
  const accepted = Promise.withResolvers<Response>();
  const fetcher = vi.fn(async (url) => (String(url).endsWith('/start') ? accepted.promise : stopOk()));
  stubFetch(fetcher);
  const owner = new CloudSession('slot', 'key');
  const playing = owner.play(source);
  await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
  owner.cancel();
  accepted.resolve(Response.json({ id: 'late', provider: 'oya-cloud', status: 'ready' }));
  await playing;
  expect(executeScript).not.toHaveBeenCalled();
  expect(fetcher.mock.calls.some(([url]) => String(url).endsWith('/late/stop'))).toBe(true);
  expect(sessionStorage.getItem('slot')).toBeNull();
});

it('recovers a lost launch response by nonce without starting another browser or running code', async () => {
  const slot = await cloudSlot('project', 'test-key');
  sessionStorage.setItem(slot, JSON.stringify({ id: '', nonce: 'previous' }));
  const paths: string[] = [];
  stubFetch(async (url: string) => {
    const path = new URL(String(url)).pathname;
    paths.push(path);
    return path.endsWith('/sessions')
      ? Response.json([
          { id: 'other', provider: 'oya-cloud', idempotencyKey: 'unrelated' },
          { id: 'mine', provider: 'oya-cloud', idempotencyKey: 'previous' },
        ])
      : stopOk();
  });
  await new CloudSession(slot, 'renewed-key').recover();
  expect(paths).toEqual(['/api/control/sessions', '/api/control/sessions/mine/stop']);
  expect(executeScript).not.toHaveBeenCalled();
  expect(sessionStorage.getItem(slot)).toBeNull();
});

it('blocks a fresh allocation until the earlier failed stop is confirmed', async () => {
  vi.useFakeTimers();
  let ok = false;
  const { nonces } = transport(() => Response.json({ ok, sandboxRemoved: ok }));
  const owner = new CloudSession('slot', 'key');
  vi.mocked(executeScript).mockImplementation(async (_input, _signal, print) => print('result'));
  const first = owner.play(source);
  await vi.runAllTimersAsync();
  await first;
  expect(owner.state).toMatchObject({ phase: 'cleanupFailed', output: 'result', closed: false });
  expect(owner.state.cleanupError).toMatch(/retry cleanup/i);
  const blocked = owner.play(source);
  await vi.runAllTimersAsync();
  await blocked;
  expect(nonces).toHaveLength(1);
  expect(executeScript).toHaveBeenCalledTimes(1);
  ok = true;
  await owner.play(source);
  expect(new Set(nonces).size).toBe(2);
  expect(owner.state.closed).toBe(true);
});

it('keeps an ambiguous launch receipt until its late admission can be stopped', async () => {
  vi.useFakeTimers();
  sessionStorage.setItem('slot', JSON.stringify({ nonce: 'late', id: '' }));
  let admitted = false;
  const paths: string[] = [];
  stubFetch(async (url: string) => {
    paths.push(new URL(url).pathname);
    return url.endsWith('/stop')
      ? stopOk()
      : Response.json(admitted ? [{ id: 'late-id', provider: 'oya-cloud', idempotencyKey: 'late' }] : []);
  });
  const owner = new CloudSession('slot', 'key');
  const first = owner.recover();
  await vi.runAllTimersAsync();
  await first;
  expect(owner.state.phase).toBe('cleanupFailed');
  expect(sessionStorage.getItem('slot')).toContain('late');
  admitted = true;
  await owner.recover();
  expect(paths.at(-1)).toBe('/api/control/sessions/late-id/stop');
  expect(sessionStorage.getItem('slot')).toBeNull();
  expect(executeScript).not.toHaveBeenCalled();
});

it('permits another Play after a definitive quota refusal', async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ error: 'Quota exceeded' }, { status: 429 }))
    .mockResolvedValueOnce(Response.json({ id: 'fresh', provider: 'oya-cloud', status: 'ready' }))
    .mockResolvedValueOnce(stopOk());
  stubFetch(fetcher);
  const owner = new CloudSession('slot', 'key');
  await owner.play(source);
  expect(sessionStorage.getItem('slot')).toBeNull();
  await owner.play(source);
  expect(owner.state.closed).toBe(true);
});

it('reconciles an undelivered launch with its original nonce on the next explicit Play', async () => {
  sessionStorage.setItem('slot', JSON.stringify({ nonce: 'previous', id: '' }));
  const seen: string[] = [];
  stubFetch(async (url: string, init?: RequestInit) => {
    if (url.endsWith('/sessions')) return Response.json([]);
    if (url.endsWith('/stop')) return stopOk();
    seen.push(new Headers(init?.headers).get('idempotency-key')!);
    return Response.json({ id: 'new', provider: 'oya-cloud', status: 'ready' });
  });
  await new CloudSession('slot', 'key').play(source);
  expect(seen).toEqual(['previous']);
  expect(sessionStorage.getItem('slot')).toBeNull();
});

it('keeps a finished run’s result when the page is left while its browser closes', async () => {
  const owner = new CloudSession('slot', 'key');
  transport(() => {
    owner.cancel();
    return stopOk();
  });
  vi.mocked(executeScript).mockImplementation(async (_input, _signal, print) => print('one'));
  await owner.play(source);
  expect(owner.state).toMatchObject({ phase: 'finished', output: 'one', stopped: false });
});

it.each([
  ['its own profile', [{ id: 'own', name: 'SDK Playground', isDefault: false }], 'own', 0],
  ['a new one, never a renamed default', [{ id: 'default', name: 'SDK Playground', isDefault: true }], 'made', 1],
])('runs on %s, so a script cannot use the project’s saved logins', async (_name, personas, used, made) => {
  const sent: Array<[string, { profile?: string }]> = [];
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const path = `${init?.method} ${new URL(url).pathname}`;
    sent.push([path, JSON.parse(String(init?.body ?? '{}'))]);
    if (path === 'GET /api/personas') return Response.json({ personas });
    if (path === 'POST /api/personas') return Response.json({ id: 'made' });
    return path.endsWith('/stop') ? stopOk() : Response.json({ id: 'cloud', provider: 'oya-cloud', status: 'ready' });
  });
  await new CloudSession('slot', 'key').play(source);
  expect(sent.find(([path]) => path.endsWith('/start'))?.[1].profile).toBe(used);
  expect(sent.filter(([path]) => path === 'POST /api/personas')).toHaveLength(made);
});
