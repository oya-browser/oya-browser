/** Off-site resources from Oya’s public benchmark fixtures. Plain links never prefetch an external check. */
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import styles from './lab.module.css';

/** Keep the displayed destinations fixed so no visitor observations enter a link. */
const EXTERNAL = [
  ['CreepJS', 'https://abrahamjuliot.github.io/creepjs/'],
  ['Bot.Sannysoft', 'https://bot.sannysoft.com/'],
  ['BrowserScan', 'https://www.browserscan.net/bot-detection'],
  ['Device and Browser Info', 'https://deviceandbrowserinfo.com/are_you_a_bot'],
  ['IPhey', 'https://iphey.com/'],
  ['Pixelscan', 'https://pixelscan.net/fingerprint-check'],
];

/** Make it clear when a visitor is about to leave the local checks. */
export function References() {
  return (
    <section className={styles.references} aria-labelledby="third-party">
      <h2 id="third-party">Third-party tests</h2>
      <p>
        These sites open in a new tab. They can see your IP address and collect their own browser data. Oya does not
        send them your report.
      </p>
      <ul>
        {EXTERNAL.map(([name, url]) => (
          <li key={name}>
            <a href={url} target="_blank" rel="noopener noreferrer">
              {name}
              <ArrowUpRight size={18} aria-hidden="true" />
            </a>
          </li>
        ))}
      </ul>
      <Link href="/research/stealth">Read Oya’s browser profile benchmark</Link>
    </section>
  );
}
