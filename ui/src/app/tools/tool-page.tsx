/** Server-rendered explanations and related checks around a single interactive report. */
import Link from 'next/link';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { TOOLS, HUB, type Tool } from './catalog';
import { Runner } from './runner';
import { Frame, LocalNote } from './frame';
import styles from './tools.module.css';

/** Static copy stays readable before hydration and when a browser blocks the test. */
export function ToolPage({ tool }: { /** Page-specific description and interpretation. */ tool: Tool }) {
  return (
    <Frame>
      <Link className={styles.back} href={HUB.path}>
        <ArrowLeft size={18} aria-hidden="true" /> Browser tools
      </Link>
      <h1>{tool.title}</h1>
      <p className={styles.lead}>{tool.description}</p>
      <LocalNote />
      <Runner id={tool.id} />
      <div className={styles.guide}>
        {tool.notes.map(([title, text]) => (
          <section key={title}>
            <h2>{title}</h2>
            <p>{text}</p>
          </section>
        ))}
        <p>
          Run this test in both browsers. Download JSON from one and select Compare JSON in the other.{' '}
          <Link href="/docs/getting-started">Connect Playwright to Oya Browser</Link>
        </p>
      </div>
      <nav aria-label="Other browser tests" className={styles.related}>
        {TOOLS.filter((item) => item.id !== tool.id).map(({ path, title }) => (
          <Link key={path} href={path} prefetch={false}>
            {title} <ArrowRight size={18} aria-hidden="true" />
          </Link>
        ))}
      </nav>
    </Frame>
  );
}
