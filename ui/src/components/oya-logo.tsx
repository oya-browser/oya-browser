/**
 * The Oya logo and the wordmark that links home. Every page draws them from here: the home page once drew its own,
 * and the console's no longer matched it.
 */
import Link from 'next/link';

/** The tile's side beside the wordmark, in pixels. */
const WORDMARK_TILE = 28;

/** The logo's props. */
interface LogoProps {
  /** Width and height in pixels. */
  size?: number;
}

/**
 * The app icon: an ivory ring over a lime one on an ink tile, drawn as in browser/build/dock-icon.svg. The tile is
 * part of the logo, so it looks the same in both themes and on any surface.
 */
export function OyaLogo({ size = WORDMARK_TILE }: LogoProps) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} fill="none" aria-hidden="true" className="oya-logo">
      <rect width="64" height="64" rx="15" fill="var(--night)" />
      <circle cx="34.75" cy="34.75" r="17" stroke="var(--lime)" strokeWidth="8" />
      <circle cx="29.25" cy="29.25" r="17" stroke="var(--ivory)" strokeWidth="8" />
    </svg>
  );
}

/** The logo and the name, in one link home. */
export function OyaWordmark({ href = '/' }: { /** Where it links. */ href?: string }) {
  return (
    <Link href={href} className="oya-wordmark" aria-label="Oya Browser home">
      <OyaLogo />
      Oya
    </Link>
  );
}
