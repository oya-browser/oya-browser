/** Make a short, deterministic announcement from the same notes as the official release. */
import { notesFor, NO_NOTES, RELEASES } from '../changelog.mjs';
import { DISCORD, HOME, HIGHLIGHTS, LIMIT, LINK_WEIGHT, DISCORD_LIMIT } from './constants.mjs';

/** Keep code identifiers such as window.lastError while dropping bare web addresses. */
function addresses(part, index, removed) {
  const inline = index % 2 === 1;
  return part.replace(/\b(?:[a-z0-9-]+\.)+[a-z]{2,}\b\S*/gi, (word) =>
    inline && /\.[a-z]+[A-Z]\w*/.test(word) ? word : removed,
  );
}

/** Prevent changelog markup, accidental mentions and extra destinations in a public post. */
function plain(line, removed = '') {
  return line
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(?:https?:\/\/|www\.)[^`\s]+|[^`\s]*[@＠][^`\s]*/gi, removed)
    .split('`')
    .map((part, index) => addresses(part, index, removed))
    .join('')
    .replace(/(?<!\w)_+|_+(?!\w)|[*~\u200b\u202a-\u202e\u2066-\u2069\ufeff\ufffe\uffff]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .normalize('NFC');
}

/** Keep complete sentences in source order and retain the standard fallback on empty releases. */
function highlights(notes) {
  const segmenter = new Intl.Segmenter('en', { granularity: 'sentence' });
  const changes = notes
    .split('\n')
    .filter((line) => line.startsWith('- '))
    .map((line) => plain(line.slice(2)));
  const items = changes.filter(Boolean).slice(0, HIGHLIGHTS);
  if (!items.length) return [NO_NOTES.split('- ').at(-1)];
  return items.map((line) => [...segmenter.segment(line)][0].segment.trim());
}

/** Discord's larger message budget can still require trimming unusually long bullets. */
function shorten(text, room) {
  if (Buffer.byteLength(text) <= room) return text;
  let prefix = '';
  for (const word of text.split(' ')) {
    const next = (prefix + ' ' + word).trim();
    if (Buffer.byteLength(next + '…') > room) break;
    prefix = next;
  }
  return prefix ? prefix + '…' : 'Updates and fixes.';
}

/** The Unicode segmenter can break before a capitalized name in phrases like “St. Louis”. */
function opening(segmenter, line) {
  const abbreviation =
    /\b(?:[a-z]|mr|mrs|ms|dr|prof|sr|jr|st|mt|ave|blvd|inc|ltd|corp|vs|etc|incl|excl|ref|fig|no|dept|approx|est|vol|rev)\.$/i;
  for (const { index, segment } of segmenter.segment(line)) {
    if (!abbreviation.test(segment.trim())) return line.slice(0, index + segment.length).trim();
  }
}

/** Take only a complete first sentence. A fragment left by link or mention removal is unsafe copy. */
function sentence(segmenter, bullet) {
  const text = opening(segmenter, plain(bullet, '\uFFFD'));
  if (!text || !/[\p{L}\p{N}]/u.test(text) || !/[.!?。！？]["'”’)]?$/.test(text)) return;
  if (/…|\.{2}|\s[.,!?]|[<>\[\]@＠\uFFFD]/.test(text)) return;
  if (text.split('(').length !== text.split(')').length) return;
  return text;
}

/** Keep changelog order inside each group. Lead with a fix that protects work or prevents crashes. */
function candidates(notes) {
  const segmenter = new Intl.Segmenter('en', { granularity: 'sentence' });
  const groups = { critical: [], highlights: [], other: [], categories: new Set() };
  let section = '';
  for (const line of notes.split('\n')) {
    if (line.startsWith('### ')) section = line.slice('### '.length).trim();
    if (line.startsWith('- ')) collect(groups, section, sentence(segmenter, line.slice('- '.length)));
  }
  return groups;
}

/** Count categories even when no individual sentence from a section fits. */
function collect(groups, section, text) {
  groups.categories.add(section);
  if (!text) return;
  const impact = /\b(?:crash(?:es|ed|ing)?|los(?:e|es|ing|t)|data loss)\b/i;
  if (section === 'Fixed' && impact.test(text)) groups.critical.push(text);
  else if (section === 'Added' || section === 'Fixed') groups.highlights.push(text);
  else groups.other.push(text);
}

/** Describe only categories present in this tag if its individual highlights cannot stand alone. */
function fallback(categories) {
  if (!categories.size) return NO_NOTES.split('- ').at(-1);
  if (categories.has('Added') && categories.has('Fixed')) return 'New features and bug fixes.';
  if (categories.has('Security')) return 'This release includes security updates.';
  if (categories.has('Fixed')) return 'This release includes bug fixes.';
  if (categories.has('Added')) return 'Explore the new features in this release.';
  if (categories.has('Documentation')) return 'This release updates the documentation.';
  return 'See what changed in the release notes.';
}

/** Budget complete sentences, including both bullet markers. UTF-8 bytes conservatively bound X weight. */
function xBody(notes, room) {
  const { critical, highlights, other, categories } = candidates(notes);
  const options = [...critical, ...highlights, ...other];
  const first = options.find((text) => Buffer.byteLength(text) <= room);
  if (!first) return fallback(categories);
  const pair = (text) => '• ' + first + '\n• ' + text;
  const second = options.find((text) => text !== first && Buffer.byteLength(pair(text)) <= room);
  return second ? pair(second) : first;
}

/** Reserve the version and all three destinations before choosing any release copy. */
export function announcement(markdown, tag) {
  const header = 'Oya Browser ' + tag + '\n\n';
  const footer = ['\n\n', '\nDevs, join Discord ', '\nGitHub '];
  const links = [HOME, DISCORD, RELEASES + '/' + tag];
  const room = LIMIT - Buffer.byteLength(header + footer.join('')) - links.length * LINK_WEIGHT;
  const body = xBody(notesFor(markdown, tag.slice(1)), room);
  return header + body + links.map((link, i) => footer[i] + link).join('');
}

/** Prevent changelog punctuation from turning into extra Discord links, mentions or formatting. */
function discordLine(text, room) {
  const escaped = text.replace(/[\\_*~\[\]()<>|#]/g, '\\$&');
  return '• ' + shorten(escaped, room);
}

/** Keep room for every trusted destination and both complete highlights under Discord's limit. */
export function discordMessage(markdown, tag) {
  const items = highlights(notesFor(markdown, tag.slice(1)));
  const header = '**Oya Browser ' + tag + '**\n\n';
  const notes = '**[Read the release notes](' + RELEASES + '/' + tag + ')**';
  const footer = '\n\n' + notes + '\n[Oya Browser](' + HOME + ') · [Developer Discord](' + DISCORD + ')';
  const fixed = header + footer + items.map(() => '• ').join('\n');
  const room = Math.floor((DISCORD_LIMIT - fixed.length) / items.length);
  return header + items.map((text) => discordLine(text, room)).join('\n') + footer;
}
