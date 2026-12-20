/**
 * The desktop browser's download links, one per platform. They use the server's
 * version-free /download routes, which redirect to the newest installer, so a
 * release never has to rewrite them (pinned names went stale and 404ed).
 * A public page links to /thanks instead, which starts the same download and
 * says what to do next.
 */

/** Platform, architecture and file for each desktop download. */
export const browserDownloads = [
  { slug: 'mac', platform: 'macOS', architecture: 'Intel + Apple Silicon', href: '/download/mac' },
  { slug: 'windows', platform: 'Windows', architecture: 'x64', href: '/download/windows' },
] as const;

/** One desktop download. */
export type BrowserDownload = (typeof browserDownloads)[number];

/** The downloads by the name a /thanks link carries. */
const BY_SLUG: Record<string, BrowserDownload> = Object.fromEntries(browserDownloads.map((d) => [d.slug, d]));

/**
 * The download a /thanks link names, or null. The page starts a download from this, so the
 * address comes from the table above and never from the link itself.
 */
export function downloadFor(slug: unknown): BrowserDownload | null {
  return typeof slug === 'string' && Object.hasOwn(BY_SLUG, slug) ? BY_SLUG[slug] : null;
}

/** The page that starts `download` and thanks the person for it. */
export const thanksHref = (download: BrowserDownload): string => `/thanks?platform=${download.slug}`;
