/** The landing navigation, with React-owned product and small-screen disclosures. */
'use client';
import { useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { ChevronDown, Download, Gauge, Menu, X } from 'lucide-react';
import { SCREENSHOT_HEIGHT, SCREENSHOT_WIDTH } from './constants';
import { GitHubMark } from '@/components/github-mark';
import { OyaWordmark } from '@/components/oya-logo';
import { foundersCall, repository } from './content';
import { Arrow } from './arrow';
import { PRODUCT, WORDS } from './nav-content';
import { useNavigation } from './use-navigation';
import styles from './nav.module.css';

/** All original Product destinations, reachable by pointer and keyboard. */
function ProductPanel({ open }: { /** Whether its trigger is expanded. */ open: boolean }) {
  return (
    <div className={styles.productPanel} id="product-links" hidden={!open}>
      {PRODUCT.map(({ group, links }) => (
        <div key={group} className={styles.column}>
          <p>{group}</p>
          {links.map(([item, what, href]) => (
            <a key={item} href={href}>
              {item} <span>{what}</span>
            </a>
          ))}
        </div>
      ))}
      <Link className={styles.menuCard} href="/#playbooks">
        <Image
          src="/playbooks-list.jpg"
          alt="The playbooks list in the Oya console"
          width={SCREENSHOT_WIDTH}
          height={SCREENSHOT_HEIGHT}
          loading="lazy"
        />
        <span>Playbooks</span>
        <span>Every run, saved as code</span>
      </Link>
    </div>
  );
}

/** Disclosure state shared by the header's small presentation components. */
type Navigation = ReturnType<typeof useNavigation>;

/** The homepage groups sign-in with the other actions. Public pages retain their shared navigation. */
type HeaderNavigation = Navigation & {
  /** Only the landing page has the installer section and the two project links. */
  home: boolean;
};

/** The whole Product row is one disclosure button: a split link and chevron left most of the row dead on phones. */
function ProductDisclosure({ state, toggle }: Navigation) {
  return (
    <div className={styles.product}>
      <button
        className={styles.expand}
        type="button"
        aria-expanded={state.product}
        aria-controls="product-links"
        onClick={() => toggle('product')}
      >
        Product <ChevronDown size={14} aria-hidden="true" />
      </button>
      <ProductPanel open={state.product} />
    </div>
  );
}

/** Following any navigation destination dismisses the small-screen disclosure. */
function NavLinks(props: HeaderNavigation) {
  const pathname = usePathname();
  const links = props.home ? WORDS.filter(({ href }) => href !== '/login') : WORDS;
  return (
    <nav
      className={styles.links}
      data-open={props.state.menu}
      aria-label="Main"
      id="main-links"
      onClick={(event) => {
        if ((event.target as Element).closest('a')) props.close();
      }}
    >
      <ProductDisclosure {...props} />
      {links.map(({ word, href }) => (
        <a key={word} href={href} aria-current={pathname === href ? 'page' : undefined}>
          {word}
        </a>
      ))}
    </nav>
  );
}

/** Keep the repository and benchmark links available even when the mobile menu is closed. */
function ProjectLinks({ close }: Pick<Navigation, 'close'>) {
  return (
    <div className={styles.projects}>
      <a href={repository} aria-label="GitHub" title="GitHub" onClick={close}>
        <GitHubMark />
      </a>
      <a
        href="https://browserwars.ai"
        aria-label="BrowserWars benchmarks"
        title="BrowserWars benchmarks"
        onClick={close}
      >
        <Gauge aria-hidden="true" />
      </a>
    </div>
  );
}

/** Keep all three actions in one keyboard sequence, even when the row moves below the wordmark. */
function HomeActions({ close }: Pick<Navigation, 'close'>) {
  return (
    <>
      <div className={styles.actions}>
        <a className="btn btn--secondary" href="/login" onClick={close}>
          Sign in
        </a>
        <a
          className="btn btn--primary"
          href={foundersCall}
          data-track="cta_clicked"
          data-track-label="header_founders"
          onClick={close}
        >
          Meet the Founders
          <Arrow />
        </a>
        <a className="btn btn--secondary" href="#download" onClick={close}>
          <Download size={16} aria-hidden="true" />
          Download
        </a>
      </div>
      <ProjectLinks close={close} />
    </>
  );
}

/** Other public pages keep their existing booking link, including the secondary action on Tools. */
function DemoLink() {
  const path = usePathname();
  const action = path === '/tools' || path?.startsWith('/tools/') ? 'btn--secondary' : 'btn--primary';
  return (
    <a
      className={`btn ${action} ${styles.demo}`}
      href={foundersCall}
      data-track="cta_clicked"
      data-track-label="header_founders"
    >
      Book a demo
      <Arrow />
    </a>
  );
}

/** Keep the shared menu trigger available beside the actions on smaller screens. */
function NavActions({ state, toggle, close, home }: HeaderNavigation) {
  return (
    <>
      {home ? <HomeActions close={close} /> : <DemoLink />}
      <button
        className={styles.toggle}
        type="button"
        aria-expanded={state.menu}
        aria-label="Menu"
        aria-controls="main-links"
        onClick={() => toggle('menu')}
      >
        {state.menu ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
      </button>
    </>
  );
}

/** A compact header keeps its disclosures local to the landing page. */
export function Nav({
  home = false,
}: {
  /** Only the homepage aligns the links with the story below. */ home?: boolean;
}) {
  const headerRef = useRef<HTMLElement>(null);
  const nav = useNavigation(headerRef);
  return (
    <header
      ref={headerRef}
      className={home ? `${styles.header} ${styles.home}` : styles.header}
      onKeyDown={nav.escape}
      onBlur={(event) => {
        // Safari never focuses a tapped button or link, so a tap blurs with no relatedTarget; closing then ate every tap in the open menu.
        const next = event.relatedTarget;
        if (next && !event.currentTarget.contains(next)) nav.close();
      }}
    >
      <div className={`wrap ${styles.bar}`}>
        <a className={styles.skip} href="#top">
          Skip to content
        </a>
        <OyaWordmark />
        <NavLinks {...nav} home={home} />
        <NavActions {...nav} home={home} />
      </div>
    </header>
  );
}
