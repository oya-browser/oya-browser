/** Unit tests for the connection request shared between tabs: who can read it, for how long, and what clears it. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { forgetConnect, pendingConnect, rememberConnect, sharedConnect } from '@/lib/connect';
import { CONNECT_REQUEST_TTL_MS } from '@/lib/constants';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  sessionStorage.clear();
  localStorage.clear();
});

describe('a shared connection request', () => {
  it('is found by another tab, which does not count it as its own', () => {
    rememberConnect('req-1');
    sessionStorage.clear();
    expect(sharedConnect()).toBe('req-1');
    expect(pendingConnect()).toBe('');
  });

  it('is gone once the server would refuse it', () => {
    vi.useFakeTimers();
    rememberConnect('req-1');
    vi.advanceTimersByTime(CONNECT_REQUEST_TTL_MS);
    expect(sharedConnect()).toBe('');
    expect(localStorage.length).toBe(0);
  });

  it.each(['not json', 'null', '{"id":7,"expiresAt":9e15}', '{"id":"req-1"}'])(
    'ignores a malformed copy: %s',
    (raw) => {
      localStorage.setItem('oya_shared_connect', raw);
      expect(sharedConnect()).toBe('');
    },
  );

  it('is forgotten once this tab has answered it', () => {
    rememberConnect('req-1');
    forgetConnect();
    expect([sharedConnect(), pendingConnect()]).toEqual(['', '']);
  });

  it('survives an older tab forgetting its own request', () => {
    rememberConnect('req-2');
    sessionStorage.setItem('oya_pending_connect', 'req-1');
    forgetConnect();
    expect(sharedConnect()).toBe('req-2');
    expect(pendingConnect()).toBe('');
  });

  it('leaves this tab working when the browser refuses shared storage', () => {
    const real = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
      if (this === localStorage) throw new Error('refused');
      real.call(this, key, value);
    });
    rememberConnect('req-1');
    expect(pendingConnect()).toBe('req-1');
  });
});
