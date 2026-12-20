/**
 * Unit tests for /thanks: a named platform starts its own download and keeps a link for when it
 * did not start; anything else starts nothing and offers both; the community links open apart
 * and are counted; the page stays out of search results.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import ThanksPage, { generateMetadata } from '@/app/thanks/page';
import { COMMUNITY } from '@/app/thanks/community';

afterEach(() => {
  cleanup();
  document.head.querySelectorAll('meta[http-equiv]').forEach((meta) => meta.remove());
});

/** Renders the page as the address `?platform=` would. */
const open = async (platform?: string | string[]) =>
  render(await ThanksPage({ searchParams: Promise.resolve({ platform }) }));

/** The download the page starts by itself, or null. */
const refresh = () => document.querySelector('meta[http-equiv="refresh"]')?.getAttribute('content') ?? null;

describe('/thanks page', () => {
  it.each([
    ['mac', 'macOS', '/download/mac'],
    ['windows', 'Windows', '/download/windows'],
  ])('starts the %s download and links it again in case it did not start', async (slug, platform, href) => {
    await open(slug);
    expect(refresh()).toBe(`1;url=${href}`);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Thanks for downloading Oya Browser.');
    expect(screen.getByText(new RegExp(`Your ${platform} download should start`))).toBeTruthy();
    const retry = screen.getByRole('link', { name: 'download it again' });
    expect(retry.getAttribute('href')).toBe(href);
    expect(retry.getAttribute('data-track-label')).toBe('thanks_retry');
  });

  it.each([[undefined], ['linux'], ['https://evil.example/x.dmg'], [['mac', 'windows']], ['constructor']])(
    'starts nothing for platform %j and offers both downloads',
    async (platform) => {
      await open(platform);
      expect(refresh()).toBeNull();
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Download Oya Browser.');
      expect(screen.getByRole('link', { name: 'Download for macOS' }).getAttribute('href')).toBe(
        '/thanks?platform=mac',
      );
      expect(screen.getByRole('link', { name: 'Download for Windows' }).getAttribute('href')).toBe(
        '/thanks?platform=windows',
      );
    },
  );

  it('asks for a GitHub star first, then Discord and X, each opening apart and counted', async () => {
    await open('mac');
    expect(COMMUNITY.map(({ href }) => href)).toEqual([
      'https://github.com/oya-browser/oya-browser',
      'https://discord.gg/wqSeXJPygn',
      'https://x.com/OyaBrowser',
    ]);
    for (const { label, href, track } of COMMUNITY) {
      const link = screen.getByRole('link', { name: label });
      expect([link.getAttribute('href'), link.getAttribute('target'), link.getAttribute('rel')]).toEqual([
        href,
        '_blank',
        'noopener noreferrer',
      ]);
      expect(link.getAttribute('data-track-label')).toBe(track);
    }
    expect(document.querySelectorAll('main .btn--primary')).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Star on GitHub' }).className).toContain('btn--primary');
  });

  it('says the next step after the download', async () => {
    await open('windows');
    expect(screen.getByText(/open Oya, complete the welcome screen, then click Connect/)).toBeTruthy();
  });

  it('is kept out of search results, and titled for what it is doing', async () => {
    const started = await generateMetadata({ searchParams: Promise.resolve({ platform: 'mac' }) });
    const choosing = await generateMetadata({ searchParams: Promise.resolve({ platform: 'linux' }) });
    expect([started.title, choosing.title]).toEqual(['Thanks for downloading', 'Download Oya Browser']);
    for (const metadata of [started, choosing]) {
      expect(metadata.robots).toEqual({ index: false, follow: false });
      expect(metadata.alternates).toBeUndefined();
    }
  });
});
