/**
 * Unit tests for /docs/<slug>.md: every part of the docs has a Markdown twin
 * with its title and its real content, and nothing else under /docs answers.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { GET } from '@/app/docs/[page]/route';
import { DOC_PAGES } from '@/app/docs/_docs/pages';
import { serveDocsHtml } from '../../../support/docs-html';

afterEach(() => vi.unstubAllGlobals());

/** Asks the route for one path segment under /docs/. */
const get = (page: string) => GET(new Request(`http://localhost/docs/${page}`), { params: Promise.resolve({ page }) });

describe('GET /docs/<slug>.md', () => {
  for (const { slug, title } of DOC_PAGES) {
    it(`serves ${slug}.md as Markdown under its title`, async () => {
      serveDocsHtml();
      const res = await get(`${slug}.md`);
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toBe('text/markdown; charset=utf-8');
      const body = await res.text();
      expect(body.startsWith(`# ${title}\n`)).toBe(true);
      expect(body).toMatch(/^## \S/m);
      expect(body.replace(/```[\s\S]*?```/g, '')).not.toMatch(/<\/?(div|p|span|a|pre|code|section)[ >]/);
    });
  }

  it('carries the prompt to try in the coding agents page as fenced code', async () => {
    serveDocsHtml();
    const body = await (await get('mcp.md')).text();
    const fences = body.match(/```[\s\S]*?```/g) ?? [];
    expect(fences.some((fence) => fence.includes('Using Oya only'))).toBe(true);
    expect(body).toContain('### Connecting an agent on your computer');
  });

  it('cuts each part from its own section only', async () => {
    serveDocsHtml();
    const reference = await (await get('api.md')).text();
    expect(reference).toContain('## Reference');
    expect(reference).not.toContain('## Getting started with Oya Browser');
  });

  it('points each twin at its own topic page as canonical, or at /docs when it has none', async () => {
    serveDocsHtml();
    expect((await get('api.md')).headers.get('link')).toBe('<https://oyabrowser.com/docs/api>; rel="canonical"');
    expect((await get('control-plane.md')).headers.get('link')).toBe('<https://oyabrowser.com/docs>; rel="canonical"');
  });

  it('answers an unknown page with a 404, without rendering anything', async () => {
    const fetch = serveDocsHtml();
    expect((await get('nope.md')).status).toBe(404);
    expect((await get('__proto__.md')).status).toBe(404);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('answers a path without .md with a 404', async () => {
    serveDocsHtml();
    expect((await get('api')).status).toBe(404);
  });

  it('answers 502 when the docs page cannot be rendered', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('down', { status: 500 })),
    );
    expect((await get('api.md')).status).toBe(502);
  });
});
