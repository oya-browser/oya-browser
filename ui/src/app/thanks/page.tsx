/**
 * The page a download link opens: it starts the installer, says what to do if it did not start,
 * and asks for one thing while the file comes down (a GitHub star, then Discord and X).
 * Readable and working without JavaScript, and kept out of search results.
 */
import type { Metadata } from 'next';
import landing from '../_home/landing.module.css';
import { Nav } from '../_home/nav';
import { Closing } from '../_home/closing';
import pricing from '../pricing/pricing-page.module.css';
import { browserDownloads, downloadFor, thanksHref, type BrowserDownload } from '@/lib/browser-downloads';
import { Community } from './community';
import styles from './thanks.module.css';

/** What both states of the page share. Not indexed: it is a step after a click, not a page to land on. */
const METADATA: Metadata = {
  description: 'Your Oya Browser download is starting. Open the app, complete the welcome screen and click Connect.',
  robots: { index: false, follow: false },
};

/** Seconds before the download starts, so the page is read first and the click is counted. */
const REFRESH_DELAY_S = 1;

/**
 * The thanks, and the download itself. The meta refresh starts it with no script and no pop-up;
 * the server answers with the installer, so the tab stays here. The sentence with the link is
 * always shown, for a browser that blocks the refresh.
 */
function Started({ download }: { /** The download the link named. */ download: BrowserDownload }) {
  return (
    <>
      <meta httpEquiv="refresh" content={`${REFRESH_DELAY_S};url=${download.href}`} />
      <h1 className={pricing.title}>Thanks for downloading Oya Browser.</h1>
      <p className={pricing.lead}>
        Your {download.platform} download should start in a moment. If it hasn’t,{' '}
        <a className="link" href={download.href} data-track="cta_clicked" data-track-label="thanks_retry">
          download it again
        </a>
        .
      </p>
    </>
  );
}

/** Both downloads, for a link that names no platform or one that does not exist. Nothing starts by itself. */
function Choose() {
  return (
    <>
      <h1 className={pricing.title}>Download Oya Browser.</h1>
      <div className={styles.choices}>
        {browserDownloads.map((download) => (
          <a
            key={download.slug}
            className="btn btn--secondary"
            href={thanksHref(download)}
            data-track="download_clicked"
            data-track-label={download.platform}
          >
            Download for {download.platform}
          </a>
        ))}
      </div>
    </>
  );
}

/** The address's query. */
interface Query {
  /** Names the download; anything else, or a repeated value, shows both. */
  platform?: string | string[];
}

/** What the address carries. */
interface Props {
  /** The query, as Next hands it to a page. */
  searchParams: Promise<Query>;
}

/** The tab's title says what the page is doing: thanking for a download it started, or offering both. */
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const started = downloadFor((await searchParams).platform);
  return { ...METADATA, title: started ? 'Thanks for downloading' : 'Download Oya Browser' };
}

/** The /thanks page. */
export default async function ThanksPage({ searchParams }: Props) {
  const download = downloadFor((await searchParams).platform);
  return (
    <div className={`${landing.page} ${pricing.pricingRoot}`}>
      <Nav />
      <main id="top" tabIndex={-1}>
        <section className={pricing.hero}>
          <div className="wrap">
            {download ? <Started download={download} /> : <Choose />}
            <p className={styles.next}>
              Next: open Oya, complete the welcome screen, then click Connect next to your agent.
            </p>
            <Community />
          </div>
        </section>
      </main>
      <Closing invitation={false} />
    </div>
  );
}
