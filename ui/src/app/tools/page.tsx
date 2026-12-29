/** An indexable directory with direct links to each browser test. */
import { HUB, toolMetadata } from './catalog';
import { Frame } from './frame';
import { Runner } from './runner';
import { References } from './references';
import styles from './tools.module.css';

/** Search and social previews for the directory itself. */
export const metadata = toolMetadata(HUB);

/** An isometric wireframe on the graphics link, drawn in the site's existing ink and lime. */
function Wireframe() {
  return (
    <svg aria-hidden="true" className={styles.mesh} viewBox="0 0 216 172" fill="none" stroke="currentColor">
      <path d="M8 137 208 37 M8 37 208 137 M108 2v168" strokeDasharray="3 5" opacity=".6" />
      <g strokeLinejoin="round">
        <path d="M108 14 180 50 108 86 36 50Z" className={styles.top} />
        <path d="M36 50v72l72 36 72-36V50M108 86v72" />
        <path d="M36 62l72 36 72-36M36 74l72 36 72-36M36 86l72 36 72-36M36 98l72 36 72-36M36 110l72 36 72-36" />
        <path d="M48 128V56M60 134V62M72 140V68M84 146V74M96 152V80M120 152V80M132 146V74M144 140V68M156 134V62M168 128V56" />
        <path
          className={styles.grid}
          d="M48 56l72-36M60 62l72-36M72 68l72-36M84 74l72-36M96 80l72-36M168 56 96 20M156 62 84 26M144 68 72 32M132 74 60 38M120 80 48 44"
        />
      </g>
    </svg>
  );
}

/** A single local run alongside linkable standalone diagnostics and optional outside references. */
export default function BrowserTools() {
  return (
    <Frame wide>
      <Runner>
        <Wireframe />
      </Runner>
      <References />
    </Frame>
  );
}
