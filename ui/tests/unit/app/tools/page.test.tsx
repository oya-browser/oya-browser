/** Public HTML should make the directory and all tests usable destinations for links and search. */
import { cleanup, render, screen, within } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import FONTSPage, { metadata as fontsMeta } from '@/app/tools/font-rendering/page';
import GRAPHICSPage, { metadata as graphicsMeta } from '@/app/tools/webgl-limits/page';
import CODECSPage, { metadata as codecsMeta } from '@/app/tools/media-codecs/page';
import LOCALEPage, { metadata as localeMeta } from '@/app/tools/locale-test/page';
import INPUTPage, { metadata as inputMeta } from '@/app/tools/input-devices/page';
import PREFERENCESPage, { metadata as preferencesMeta } from '@/app/tools/display-preferences/page';
import CSSPage, { metadata as cssMeta } from '@/app/tools/css-support/page';
import COOKIESPage, { metadata as cookiesMeta } from '@/app/tools/cookie-test/page';
import STORAGEPage, { metadata as storageMeta } from '@/app/tools/storage-test/page';
import PERMISSIONSPage, { metadata as permissionsMeta } from '@/app/tools/permissions-test/page';
import PRIVACYPage, { metadata as privacyMeta } from '@/app/tools/privacy-settings/page';
import NETWORKPage, { metadata as networkMeta } from '@/app/tools/network-test/page';
import TIMINGPage, { metadata as timingMeta } from '@/app/tools/navigation-timing/page';
import FRAMESPage, { metadata as framesMeta } from '@/app/tools/frame-pacing/page';
import JAVASCRIPTPage, { metadata as javascriptMeta } from '@/app/tools/javascript-benchmark/page';
import Hub, { metadata as hub } from '@/app/tools/page';
import WebGL, { metadata as webgl } from '@/app/tools/webgl-test/page';
import Fingerprint, { metadata as fingerprint } from '@/app/tools/browser-fingerprint/page';
import Compatibility, { metadata as compatibility } from '@/app/tools/browser-compatibility/page';
import Canvas, { metadata as canvas } from '@/app/tools/canvas-test/page';
import Audio, { metadata as audio } from '@/app/tools/web-audio-test/page';
import Display, { metadata as display } from '@/app/tools/screen-test/page';
import Media, { metadata as media } from '@/app/tools/webrtc-test/page';
import { SITE_ALTERNATE_TYPES, SITE_URL } from '@/lib/site';
import sitemap from '@/app/sitemap';

const pages = [
  { path: '/tools/font-rendering', title: 'Font rendering', Page: FONTSPage, metadata: fontsMeta },
  { path: '/tools/webgl-limits', title: 'WebGL limits', Page: GRAPHICSPage, metadata: graphicsMeta },
  { path: '/tools/media-codecs', title: 'Media codec support', Page: CODECSPage, metadata: codecsMeta },
  { path: '/tools/locale-test', title: 'Locale and time', Page: LOCALEPage, metadata: localeMeta },
  { path: '/tools/input-devices', title: 'Input devices', Page: INPUTPage, metadata: inputMeta },
  {
    path: '/tools/display-preferences',
    title: 'Display preferences',
    Page: PREFERENCESPage,
    metadata: preferencesMeta,
  },
  { path: '/tools/css-support', title: 'CSS support', Page: CSSPage, metadata: cssMeta },
  { path: '/tools/cookie-test', title: 'First-party cookies', Page: COOKIESPage, metadata: cookiesMeta },
  { path: '/tools/storage-test', title: 'Browser storage', Page: STORAGEPage, metadata: storageMeta },
  { path: '/tools/permissions-test', title: 'Site permissions', Page: PERMISSIONSPage, metadata: permissionsMeta },
  { path: '/tools/privacy-settings', title: 'Privacy signals', Page: PRIVACYPage, metadata: privacyMeta },
  { path: '/tools/network-test', title: 'Network conditions', Page: NETWORKPage, metadata: networkMeta },
  { path: '/tools/navigation-timing', title: 'Navigation timing', Page: TIMINGPage, metadata: timingMeta },
  { path: '/tools/frame-pacing', title: 'Frame pacing', Page: FRAMESPage, metadata: framesMeta },
  {
    path: '/tools/javascript-benchmark',
    title: 'JavaScript benchmark',
    Page: JAVASCRIPTPage,
    metadata: javascriptMeta,
  },
  { path: '/tools/canvas-test', title: 'Canvas test', Page: Canvas, metadata: canvas },
  { path: '/tools/web-audio-test', title: 'Web Audio test', Page: Audio, metadata: audio },
  { path: '/tools/screen-test', title: 'Screen and viewport test', Page: Display, metadata: display },
  { path: '/tools/webrtc-test', title: 'WebRTC and media test', Page: Media, metadata: media },
  { path: '/tools/webgl-test', title: 'WebGL test', Page: WebGL, metadata: webgl },
  { path: '/tools/browser-fingerprint', title: 'Browser fingerprint', Page: Fingerprint, metadata: fingerprint },
  {
    path: '/tools/browser-compatibility',
    title: 'Browser compatibility',
    Page: Compatibility,
    metadata: compatibility,
  },
];

afterEach(cleanup);

describe('browser test discovery', () => {
  it('links directly to all 22 tests and back to the hub from the public footer', () => {
    render(<Hub />);
    const main = within(screen.getByRole('main'));
    for (const { path, title } of pages)
      expect(main.getByRole('link', { name: title }).getAttribute('href')).toBe(path);
    const footer = within(screen.getByRole('contentinfo'));
    expect(footer.getByRole('link', { name: 'Browser tools' }).getAttribute('href')).toBe('/tools');
  });

  it('keeps third-party tests separate with fixed destinations and no referrer', () => {
    render(<Hub />);
    const resources = within(screen.getByRole('region', { name: 'Third-party tests' }));
    const links = resources.getAllByRole('link').filter((a) => a.hasAttribute('target'));
    expect(links.map((a) => new URL(a.getAttribute('href')!).hostname)).toEqual([
      'abrahamjuliot.github.io',
      'bot.sannysoft.com',
      'www.browserscan.net',
      'deviceandbrowserinfo.com',
      'iphey.com',
      'pixelscan.net',
    ]);
    for (const link of links) expect(link.getAttribute('rel')).toContain('noreferrer');
    expect(resources.getByRole('link', { name: /Oya’s browser profile benchmark/ }).getAttribute('href')).toBe(
      '/research/stealth',
    );
    expect(screen.getByRole('main').querySelector('iframe')).toBeNull();
  });

  it('gives each page a distinct canonical, preview and sitemap entry', () => {
    const all = [...pages, { path: '/tools', metadata: hub }];
    expect(new Set(all.map(({ metadata }) => metadata.title)).size).toBe(all.length);
    expect(new Set(all.map(({ metadata }) => metadata.description)).size).toBe(all.length);
    for (const { path, metadata } of all) {
      expect(metadata.alternates).toEqual({ canonical: path, types: SITE_ALTERNATE_TYPES });
      expect(metadata.openGraph?.url).toBe(path);
      expect(metadata.twitter?.description).toBe(metadata.description);
      expect(sitemap().filter((entry) => entry.url === SITE_URL + path)).toHaveLength(1);
    }
  });

  it.each(pages)('renders $title guidance and navigation before any check runs', ({ Page, metadata, title, path }) => {
    const html = renderToStaticMarkup(<Page />);
    const fixture = document.createElement('div');
    fixture.innerHTML = html;
    const main = within(fixture.querySelector('main')!);
    expect(main.getByRole('heading', { level: 1 }).textContent).toBe(title);
    expect(main.getByText(String(metadata.description))).toBeTruthy();
    expect(main.getAllByRole('heading', { level: 2 }).length).toBeGreaterThan(1);
    expect(main.getByRole('button', { name: 'Run test' })).toBeTruthy();
    expect(main.queryByRole('button', { name: 'Copy results' })).toBeNull();
    expect(main.getByRole('link', { name: 'Browser tools' }).getAttribute('href')).toBe('/tools');
    const links = [...fixture.querySelectorAll('nav[aria-label="Other browser tests"] a')].map((l) =>
      l.getAttribute('href'),
    );
    expect(links.sort()).toEqual(
      pages
        .filter((p) => p.path !== path)
        .map((p) => p.path)
        .sort(),
    );
  });
});
