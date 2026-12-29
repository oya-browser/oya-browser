/** Public tools share the site's reading column and navigation, independent of account state. */
import type { ReactNode } from 'react';
import { ShieldCheck } from 'lucide-react';
import { SiteHeader } from '../_home/site-header';
import { SiteFooter } from '../_home/site-footer';
import page from '../page.module.css';
import notes from '../release-notes/release-notes.module.css';
import styles from './tools.module.css';

/** Preserve the site skip link and the public light theme on every tool route. */
export function Frame({
  children,
  wide,
}: {
  /** The directory or a test with its explanation. */ children: ReactNode;
  /** The hub needs extra width for summaries. */ wide?: boolean;
}) {
  return (
    <div className={page.page}>
      <SiteHeader />
      <div className={page.container}>
        <main id="top" tabIndex={-1} className={`${notes.main} ${styles.main} ${wide ? styles.wide : ''}`}>
          {children}
        </main>
      </div>
      <SiteFooter />
    </div>
  );
}

/** Explain how results are handled before visitors start a check. */
export function LocalNote() {
  return (
    <p className={styles.privacy}>
      <ShieldCheck size={20} aria-hidden="true" />
      Results stay in this tab unless you copy or download them.
    </p>
  );
}
