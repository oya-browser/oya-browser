/** A fetch stand-in that knows the project's profiles, so each test only answers for its browser. */
import { vi } from 'vitest';

/** Answer the profile lookup that comes before every start, and pass the rest to `answer`. */
export function stubFetch(answer: (url: string, init?: RequestInit) => Promise<Response>) {
  vi.stubGlobal('fetch', async (url: RequestInfo | URL, init?: RequestInit) =>
    new URL(String(url), 'https://example.test').pathname === '/api/personas'
      ? Response.json({ personas: [{ id: 'own', name: 'SDK Playground', isDefault: false }] })
      : answer(String(url), init),
  );
}
