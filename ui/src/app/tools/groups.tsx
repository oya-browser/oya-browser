/** Accessible disclosures let visitors scan results and open individual test pages separately. */
import { useState } from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  AudioLines,
  Box,
  ChevronDown,
  Fingerprint,
  Monitor,
  Paintbrush,
  PanelsTopLeft,
  Video,
  Type,
  Cpu,
  Film,
  Languages,
  MousePointer2,
  Sun,
  CodeXml,
  Cookie,
  HardDrive,
  LockKeyhole,
  ShieldCheck,
  Wifi,
  Timer,
  Activity,
  Braces,
} from 'lucide-react';
import { visible, type Group, type Id } from './report';
import type { Test } from './use-test';
import { Results } from './results';
import styles from './lab.module.css';
import directory from './directory.module.css';

/** Each check keeps a recognizable symbol from the idle directory through comparison. */
const ICONS = {
  fingerprint: Fingerprint,
  webgl: Box,
  canvas: Paintbrush,
  audio: AudioLines,
  display: Monitor,
  media: Video,
  compatibility: PanelsTopLeft,
  fonts: Type,
  graphics: Cpu,
  codecs: Film,
  locale: Languages,
  input: MousePointer2,
  preferences: Sun,
  css: CodeXml,
  cookies: Cookie,
  storage: HardDrive,
  permissions: LockKeyhole,
  privacy: ShieldCheck,
  network: Wifi,
  timing: Timer,
  frames: Activity,
  javascript: Braces,
};

/** Short, measured findings. Keep browser identification details inside the disclosure. */
const HEADLINES: Partial<Record<Id, (values: Record<string, string>) => string>> = {
  fonts: (v) => 'Serif ' + v['Serif width'] + ' · Sans ' + v['Sans width'],
  graphics: (v) => 'Texture edge ' + v['Texture edge'] + ' · ' + v.Extensions + ' extensions',
  locale: (v) => v['Formatting locale'] + ' · ' + v.Calendar + ' · UTC offset ' + v['Current UTC offset'],
  input: (v) => 'Pointer ' + v['Primary pointer'] + ' · ' + v['Primary hover'],
  preferences: (v) => v['Color scheme'] + ' · Motion ' + v['Reduced motion'],
  cookies: (v) => 'Readback ' + v['Cookie readback'] + ' · Removal ' + v['Cookie removal'],
  storage: (v) => 'Local ' + v['Local storage'] + ' · Session ' + v['Session storage'],
  network: (v) => v['Document protocol'] + ' · ' + v['Transfer size'],
  timing: (v) => 'DNS ' + v['DNS lookup'] + ' · First byte ' + v['First byte'],
  frames: (v) => 'Median ' + v['Median frame'] + ' · Longest ' + v['Longest frame'],
  javascript: (v) => 'Median ' + v['Median batch'] + ' · Total ' + v['Compute time'],
  fingerprint: (v) => [v.Language, v['Time zone'], v['Logical processors'] + ' logical processors'].join(' · '),
  webgl: (v) => `WebGL 1: ${v['WebGL 1']} · WebGL 2: ${v['WebGL 2']} · ${v['Rendering sample']}`,
  canvas: (v) => `${v['Pixel readback']} · ${v['Drawing size']}`,
  audio: (v) => `${v['Sample rate']} · Peak ${v['Peak level']} · RMS ${v['RMS level']}`,
  display: (v) => `Viewport ${v.Viewport} · Pixel ratio ${v['Pixel ratio']}`,
  media: (v) => `Camera: ${v['Camera permission']} · Microphone: ${v['Microphone permission']}`,
  compatibility: (v) =>
    `${Object.values(v).filter((x) => x === 'Available').length} of ${Object.keys(v).length} APIs available`,
};

/** Make a complete failure legible and avoid presenting a guessed score. */
function finding(group: Group, running: boolean) {
  if (!group.result) return running ? 'Checking…' : group.tool.summary;
  const [first] = group.result.values;
  if (first !== 'Available' && group.result.values.every((v) => v === first)) return first;
  const values = Object.fromEntries(group.rows.map(({ label, value }) => [label, value ?? '']));
  const count = group.rows.filter((row) => row.recorded).length;
  return HEADLINES[group.tool.id]?.(values) ?? count + ' of ' + group.rows.length + ' readings recorded';
}

/** A link visits a test. The independent toggle shows the full report without leaving the page. */
function Disclosure({
  group,
  test,
  match,
}: {
  /** Expand matching labels after a text search. */ match?: boolean;
  /** Static details and readings for one tool. */ group: Group;
  /** Shared progress and comparison mode. */ test: Test;
}) {
  const { tool, changed, result } = group;
  const [expanded, expand] = useState<boolean>();
  const open = expanded ?? (match || changed > 0 || !!result?.trace || !!test.only);
  const Icon = ICONS[tool.id];
  return (
    <section className={styles.group} aria-labelledby={tool.id}>
      <div className={styles.summary}>
        <Icon size={24} aria-hidden="true" />
        <h3>
          <Link href={tool.path} prefetch={false} id={tool.id}>
            {tool.title}
            <ArrowUpRight size={16} aria-hidden="true" />
          </Link>
        </h3>
        <p>{finding(group, test.running)}</p>
        {(changed > 0 || group.missing > 0) && (
          <strong>
            {[changed ? changed + ' changed' : '', group.missing ? group.missing + ' missing' : '']
              .filter(Boolean)
              .join(' · ')}
          </strong>
        )}
        <button
          type="button"
          aria-label={tool.title + ' details'}
          aria-expanded={open}
          aria-controls={tool.id + '-details'}
          onClick={() => expand(!open)}
        >
          <ChevronDown size={21} aria-hidden="true" />
        </button>
      </div>
      <div hidden={!open} id={tool.id + '-details'}>
        {open && <Results group={group} test={test} />}
      </div>
    </section>
  );
}

/** Users can browse by task or jump directly to a reading. */
const SECTIONS = [
  ['browser', 'Browser & device', ['fingerprint', 'locale', 'input', 'compatibility']],
  ['graphics-layout', 'Graphics & layout', ['webgl', 'graphics', 'canvas', 'fonts', 'display', 'preferences', 'css']],
  ['media-tests', 'Media', ['audio', 'media', 'codecs']],
  ['site-privacy', 'Privacy & storage', ['cookies', 'storage', 'permissions', 'privacy']],
  ['performance', 'Network & performance', ['network', 'timing', 'frames', 'javascript']],
] as const;
/** Keep sections and rows in a fixed order, independent of measurement timing. */
function sections(test: Test, filter: string) {
  const needle = filter.trim().toLowerCase();
  return SECTIONS.map(([id, title, ids]) => {
    const groups = ids
      .map((key) => test.groups.find((g) => g.tool.id === key)!)
      .filter((group) => {
        if (!group.rows.some((r) => visible(r, test.only, group.tool.id, false))) return false;
        const terms = [title, group.tool.title, group.tool.summary, ...group.rows.map((row) => row.label)];
        return terms.join(' ').toLowerCase().includes(needle);
      });
    return { id, title, groups };
  }).filter((s) => s.groups.length);
}
/** A labelled search keeps the list keyboard accessible. */
function Search({
  filter,
  search,
}: {
  /** Visitor filter. */ filter: string;
  /** Apply a directory filter. */ search: (text: string) => void;
}) {
  return (
    <div className={directory.find}>
      <label>
        Find a test or reading
        <input
          type="search"
          value={filter}
          onChange={(e) => search(e.target.value)}
          placeholder="Try DNS, GPU or clipboard"
        />
      </label>
      {filter && (
        <button type="button" onClick={() => search('')}>
          Clear search
        </button>
      )}
    </div>
  );
}
/** Search remains a view filter. Runs and file exports always cover the full catalog. */
export function Groups({ test }: { /** View of this run and its predecessor. */ test: Test }) {
  const [filter, search] = useState('');
  const list = sections(test, filter);
  return (
    <section aria-label="Local tests" className={directory.list}>
      <Search filter={filter} search={search} />
      <nav aria-label="Test categories">
        {list.map(({ id, title }) => (
          <a key={id} href={'#' + id}>
            {title}
          </a>
        ))}
      </nav>
      {!list.length && (
        <p role="status">
          {test.only
            ? 'No matches for this filter. Clear the search or show all readings.'
            : 'No matching tests. Try a different word.'}
        </p>
      )}
      {list.map(({ id, title, groups }) => (
        <section key={id} aria-labelledby={id}>
          <h2 id={id} className={styles.heading} tabIndex={-1}>
            {title}
          </h2>
          {groups.map((group) => (
            <Disclosure
              key={[group.tool.id, test.sequence, test.only, test.imported, filter.trim()].join('/')}
              group={group}
              test={test}
              match={!!filter.trim()}
            />
          ))}
        </section>
      ))}
      <p className={styles.legend}>
        Blocked means the browser prevented a check. Unavailable means no usable value was returned. Denied is a
        permission state for this site. Counts exclude repeated display details and fixed test settings.
      </p>
    </section>
  );
}
