/** A real, silent product recording introduces the task before the separate interactive simulation. */
'use client';
import { POSTER_HEIGHT, POSTER_WIDTH } from './constants';
import { HERO_POSTER } from './content';
import { useRecordedDemo, VIDEO_MESSAGES } from './use-recorded-demo';
import { ArrowUpRight, Play } from 'lucide-react';
import styles from './recorded-demo.module.css';

/** The shared recovery controller leaves native media playback in charge. */
type Player = ReturnType<typeof useRecordedDemo>;

/** Intrinsic dimensions reserve space even when playback is unavailable or deferred. */
function Recording({ attach, failed, loaded, resumed, state, play }: Player) {
  return (
    <div className={styles.chassis}>
      <video
        ref={attach}
        src="/prior-auth.mp4"
        poster={HERO_POSTER}
        width={POSTER_WIDTH}
        height={POSTER_HEIGHT}
        controls={state !== 'ready'}
        tabIndex={state === 'ready' ? -1 : 0}
        loop
        muted
        playsInline
        preload={state === 'ready' ? 'none' : 'metadata'}
        onError={failed}
        onPlaying={resumed}
        onLoadedMetadata={loaded}
        aria-label="Recorded demo: Oya files a prior authorization on a mock payer portal"
      >
        Your browser cannot play this recording. <a href="#workflows">Explore the interactive walkthrough.</a>
      </video>
      {state === 'ready' && (
        <button type="button" className={styles.play} aria-label="Play recorded demo" onClick={play}>
          <Play aria-hidden="true" strokeWidth={1.5} fill="currentColor" />
        </button>
      )}
    </div>
  );
}

/** Recovery persists after the first failure so retries keep their keyboard focus. */
function Recovery({ state, retry }: Pick<Player, 'state' | 'retry'>) {
  return (
    <div className={styles.recovery} hidden={state === 'ready' || state === 'playing'}>
      <p role="status">{VIDEO_MESSAGES[state]}</p>
      <button className={`link ${styles.retry}`} type="button" onClick={retry}>
        Try again
      </button>
    </div>
  );
}

/** Visitors can watch the muted recording or continue to the simulation without signing in. */
export function RecordedDemo() {
  const player = useRecordedDemo();
  return (
    <section className={styles.section} id="recorded-demo" aria-label="Product demo video">
      <figure className={styles.recording}>
        <Recording {...player} />
        <Recovery state={player.state} retry={player.retry} />
        <div className={styles.links}>
          <a className="link" href="#workflows">
            Explore walkthrough <ArrowUpRight aria-hidden="true" />
          </a>
        </div>
      </figure>
    </section>
  );
}
