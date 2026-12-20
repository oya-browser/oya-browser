/**
 * The three things the thank-you page asks for, in order of how much each helps: a GitHub star
 * (the page's one primary action), the Discord, and X.
 */
import { Arrow } from '../_home/arrow';
import { discord, repository } from '../_home/content';
import { X_URL } from '@/lib/site';
import styles from './thanks.module.css';

/** One place to follow the project. */
interface Place {
  /** Its heading. */
  title: string;
  /** Why it is worth a click. */
  line: string;
  /** The button's label. */
  label: string;
  /** Where the button goes. */
  href: string;
  /** The label its click is counted under. */
  track: string;
}

/** The places, the first being the primary action. */
export const COMMUNITY: readonly Place[] = [
  {
    title: 'Star Oya on GitHub',
    line: 'A star helps other developers find Oya.',
    label: 'Star on GitHub',
    href: repository,
    track: 'thanks_github',
  },
  {
    title: 'Join the Discord',
    line: 'Get setup help and tell us what to build next.',
    label: 'Join Discord',
    href: discord,
    track: 'thanks_discord',
  },
  {
    title: 'Follow on X',
    line: 'Releases and tips as they ship.',
    label: 'Follow @OyaBrowser',
    href: X_URL,
    track: 'thanks_x',
  },
];

/** The places as columns split by hairlines, like the plan row; one column on a narrow screen. */
export function Community() {
  return (
    <div className={styles.community}>
      {COMMUNITY.map(({ title, line, label, href, track }, index) => (
        <article key={track} className={styles.place} aria-label={title}>
          <h2>{title}</h2>
          <p>{line}</p>
          <a
            className={index === 0 ? 'btn btn--primary' : 'btn btn--secondary'}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            data-track="cta_clicked"
            data-track-label={track}
          >
            {label}
            {index === 0 && <Arrow />}
          </a>
        </article>
      ))}
    </div>
  );
}
