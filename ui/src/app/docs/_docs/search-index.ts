/**
 * The docs search: a hand-kept index of headings and key sentences, each
 * pointing at the section it lives in, and the substring search over it.
 */
import { DEDUPE_PREFIX_LENGTH, MAX_HITS, MIN_ENTRY_LENGTH, MIN_QUERY_LENGTH, SNIPPET_CONTEXT } from './constants';
import { SEARCH_ITEMS } from './search-items';

/** One searchable line. */
interface SearchIndexEntry {
  /** The text matched against. */
  text: string;
  /** The section it jumps to ('' for the top of the page). */
  id: string;
  /** The element it came from (H2, P, LI…). */
  tag: string;
}

/** One result. */
export interface SearchHit {
  /** The section it jumps to. */
  id: string;
  /** The match with some context around it. */
  snippet: string;
  /** The element it came from. */
  tag: string;
}

/** The lines for the parts written by hand: the page's own heading, the architecture part and the older API sections. */
const OWN_ITEMS: [string, string, string][] = [
  ['HIPAA compliant agentic browser', '', 'H1'],
  ['Oya completes one payer portal case. You keep the steps as code.', '', 'P'],
  ['Control Plane Architecture', 'control-plane', 'H2'],
  [
    'The control plane model vs raw browser runners like Browserbase, Steel, Anchor, Browser Use.',
    'control-plane',
    'P',
  ],
  ['Why Oya, 10x Comparison', 'comparison', 'H2'],
  ['Detailed comparison vs single-vendor runners: Browserbase, Steel, Anchor, Browser Use.', 'comparison', 'P'],
  ['Multi-Provider Routing & Failover', 'routing-failover', 'H2'],
  [
    'Configuring provider priorities, session capacities, and zero-rewrite automatic failover.',
    'routing-failover',
    'P',
  ],
  ['Stealth Benchmarks & Verification', 'stealth-benchmarks', 'H2'],
  ['Benchmarking anti-detection evasion live against CreepJS and Bot.Sannysoft.', 'stealth-benchmarks', 'P'],
];

/** [text, section id, tag] for every searchable line. */
const ITEMS: [string, string, string][] = [...OWN_ITEMS, ...SEARCH_ITEMS];

/** The index, without entries too short to be worth matching. */
const SEARCH_INDEX: SearchIndexEntry[] = ITEMS.filter(([text]) => text.length >= MIN_ENTRY_LENGTH).map(
  ([text, id, tag]) => ({ text, id, tag }),
);

/** The match at `pos` with context either side, ellipsized where cut. */
function snippetOf(text: string, pos: number, length: number): string {
  const start = Math.max(0, pos - SNIPPET_CONTEXT);
  const end = Math.min(text.length, pos + length + SNIPPET_CONTEXT);
  return (start > 0 ? '...' : '') + text.slice(start, end) + (end < text.length ? '...' : '');
}

/** The hit for one entry, or null when it does not match or repeats one already found. */
function hitFor(entry: SearchIndexEntry, query: string, seen: Set<string>): SearchHit | null {
  const pos = entry.text.toLowerCase().indexOf(query);
  const key = entry.id + '|' + entry.text.slice(0, DEDUPE_PREFIX_LENGTH);
  if (pos === -1 || seen.has(key)) return null;
  seen.add(key);
  return { id: entry.id, snippet: snippetOf(entry.text, pos, query.length), tag: entry.tag };
}

/** Matches in index order, at most MAX_HITS. */
function collectHits(query: string): SearchHit[] {
  const hits: SearchHit[] = [];
  const seen = new Set<string>();
  for (const entry of SEARCH_INDEX) {
    const hit = hitFor(entry, query, seen);
    if (hit && hits.push(hit) >= MAX_HITS) break;
  }
  return hits;
}

/** Results for a query; null when the query is too short to show any. */
export function searchDocs(q: string): SearchHit[] | null {
  const query = q.trim().toLowerCase();
  if (!query || query.length < MIN_QUERY_LENGTH) return null;
  return collectHits(query);
}
