/** Exercise the real head through Next's insertion context and through ordinary React remounts. */
import { type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { cleanup, render } from '@testing-library/react';
import { ServerInsertedHTMLContext } from 'next/navigation';
import { afterEach, describe, it, expect, vi } from 'vitest';
import RootLayout from '@/app/layout';
import { THEME_SCRIPT } from '@/lib/theme-script';

const request = vi.hoisted(() => ({ nonce: 'sample' }));
vi.mock('next/font/google', () => ({ DM_Sans: () => ({ variable: 'sans' }), Anton: () => ({ variable: 'anton' }) }));
vi.mock('next/headers', () => ({ headers: async () => new Headers({ 'x-nonce': request.nonce }) }));
vi.mock('@/components/auth-provider', () => ({ AuthProvider: () => null }));
afterEach(cleanup);

describe('root head', () => {
  it('flushes the executable theme exactly once per document and keeps nonced structured data in the tree', async () => {
    for (const nonce of ['first-request', 'second-request']) {
      request.nonce = nonce;
      const callbacks: Array<() => ReactNode> = [];
      const tree = await RootLayout({ children: null });
      const html = renderToStaticMarkup(
        <ServerInsertedHTMLContext.Provider
          value={(cb) => {
            callbacks.push(cb);
          }}
        >
          {tree}
        </ServerInsertedHTMLContext.Provider>,
      );
      const flush = () => renderToStaticMarkup(<>{callbacks.map((cb) => cb())}</>);
      expect(html).toContain('type="application/ld+json"');
      expect(html).toContain('nonce="' + nonce + '"');
      expect(html).not.toContain(THEME_SCRIPT);
      expect(flush()).toBe('<script nonce="' + nonce + '">' + THEME_SCRIPT + '</script>');
      expect(flush()).toBe('');
    }
  });
  it('never asks React to mount executable scripts on client navigation', async () => {
    const log = vi.spyOn(console, 'error');
    const tree = await RootLayout({ children: null });
    const head = tree.props.children[0].props.children;
    const mounted = render(<>{head}</>);
    mounted.unmount();
    const again = render(<>{head}</>);
    expect(again.container.querySelector('script[type="application/ld+json"]')).toBeTruthy();
    expect(again.container.querySelector('script:not([type])')).toBeNull();
    expect(log.mock.calls.flat().join(' ')).not.toContain('Encountered a script tag');
  });
});
