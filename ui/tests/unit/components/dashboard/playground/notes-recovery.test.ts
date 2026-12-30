/** A failed Notes run must release its private profile and allow a later Play to start independently. */
import { afterEach, expect, it, vi } from 'vitest';
import { CloudSession } from '@/components/dashboard/playground/cloud-session';
import { EXAMPLE_SOURCES } from '@/components/dashboard/playground/examples';
import { notesFixture } from './notes-fixture.mjs';

const source = EXAMPLE_SOURCES['Saved login with Notes'];
const owner = () => new CloudSession('test-slot', 'unit-key');

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

it('reconciles an undelivered start only on explicit Play and never submits a task on the recovered browser', async () => {
  vi.useFakeTimers();
  const calls: string[] = [];
  const host = notesFixture('', (action) => calls.push(action));
  const admissions: string[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/sessions')) return Response.json([]);
    if (url.endsWith('/start')) {
      admissions.push(String(init.body) + new Headers(init.headers).get('idempotency-key'));
      if (admissions.length === 1) throw Error('Start did not reach server');
    }
    return host(url, init);
  });
  const first = owner();
  const pending = first.play(source);
  await vi.runAllTimersAsync();
  await pending;
  expect(first.state.phase).toBe('cleanupFailed');
  const second = owner();
  const revisit = second.recover();
  await vi.runAllTimersAsync();
  await revisit;
  expect(admissions).toHaveLength(1);
  await second.play(source);
  expect(admissions[1]).toEqual(admissions[0]);
  expect(new Set(admissions).size).toBe(4);
  expect(calls.slice(0, 5)).toEqual(['created p1', 'started p1', 'stopped p1', 'removed p1', 'created p2']);
  expect(second.state.error).toBe('');
  expect(sessionStorage.getItem('test-slot')).toBeNull();
});

it('removes the right profile even when only the outer shutdown retry succeeds', async () => {
  const calls: string[] = [];
  const host = notesFixture('', (action) => calls.push(action));
  let failed = 0;
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/stop') && failed++ < 2) return Response.json({ error: 'Busy' }, { status: 503 });
    return host(url, init);
  });
  const session = owner();
  await session.play(source);
  expect(session.state.closed).toBe(true);
  expect(calls.slice(-2)).toEqual(['stopped p1', 'removed p1']);
  expect(sessionStorage.getItem('test-slot')).toBeNull();
});

it('refuses a foreign profile in a recovered receipt', async () => {
  vi.useFakeTimers();
  sessionStorage.setItem('test-slot', JSON.stringify({ temporary: 'other', id: 'b', nonce: 'old' }));
  const requests: string[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    requests.push(String(init.method));
    if (url.endsWith('/stop')) return Response.json({ ok: true, sandboxRemoved: true });
    return Response.json({ id: 'other', name: 'A personal profile' });
  });
  const session = owner();
  const pending = session.recover();
  await vi.runAllTimersAsync();
  await pending;
  expect(requests).not.toContain('DELETE');
  expect(session.state.phase).toBe('cleanupFailed');
});

it('does not mistake the words “fresh login” in the private note for a logout', async () => {
  vi.useFakeTimers();
  const calls: string[] = [];
  vi.stubGlobal(
    'fetch',
    notesFixture('hidden-logout', (event) => calls.push(event)),
  );
  const session = owner();
  const pending = session.play(source);
  await vi.runAllTimersAsync();
  await pending;
  expect(session.state.error).toContain('Sign out');
  expect(session.state.output).not.toContain('Signed out.');
  expect(calls).not.toContain('created p3');
});

it('retains the profile-only receipt before saving credentials and through deletion failures', async () => {
  vi.useFakeTimers();
  const events: string[] = [];
  let receipt,
    fail = true;
  const host = notesFixture('', (action) => events.push(action));
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/credentials')) receipt = sessionStorage.getItem('test-slot');
    if (url.endsWith('/personas/p2') && init.method === 'DELETE' && fail)
      return Response.json({ error: 'Busy' }, { status: 503 });
    return host(url, init);
  });
  const first = owner();
  const pending = first.play(source);
  await vi.runAllTimersAsync();
  await pending;
  expect(JSON.parse(String(receipt))).toMatchObject({ temporary: 'p2', profileOnly: true, id: '' });
  expect(first.state.phase).toBe('cleanupFailed');
  expect(sessionStorage.getItem('test-slot')).toBe(receipt);
  fail = false;
  await owner().recover();
  expect(events.filter((event) => event === 'stopped p2')).toHaveLength(1);
  expect(events.at(-1)).toBe('removed p2');
  expect(sessionStorage.getItem('test-slot')).toBeNull();
});

it('recovers a lost successful DELETE via a 404 and allows the next Play', async () => {
  const events: string[] = [];
  let deleted = false;
  const host = notesFixture('', (action) => events.push(action));
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/personas/p1') && deleted) return Response.json({ error: 'Gone' }, { status: 404 });
    const response = await host(url, init);
    if (url.endsWith('/personas/p1') && init.method === 'DELETE') {
      deleted = true;
      throw Error('Reply lost');
    }
    return response;
  });
  await owner().play(source);
  expect(events.filter((event) => event === 'removed p1')).toHaveLength(1);
  expect(sessionStorage.getItem('test-slot')).toBeNull();
  const next = owner();
  await next.play(source);
  expect(next.state.error).toBe('');
  expect(events).toContain('removed p4');
});

it('reports uncertain profile creation without guessing an id to delete', async () => {
  const host = vi.fn(async () => {
    throw Error('Network lost');
  });
  vi.stubGlobal('fetch', host);
  const session = owner();
  await session.play(source);
  expect(session.state.output).toContain('Could not confirm temporary profile creation');
  expect(host).toHaveBeenCalledTimes(1);
});
