/** Make a short, deterministic announcement from the same notes as the official release. */
import { notesFor, NO_NOTES, RELEASES } from '../changelog.mjs';
import { DISCORD, HOME, HIGHLIGHTS, LIMIT, LINK_WEIGHT, DISCORD_LIMIT } from './constants.mjs';

/** Keep code identifiers such as window.lastError while dropping bare web addresses. */
function addresses(part, index) {
  const inline = index % 2 === 1;
  return part.replace(/\b(?:[a-z0-9-]+\.)+[a-z]{2,}\b\S*/gi, (word) =>
    inline && /\.[a-z]+[A-Z]\w*/.test(word) ? word : '',
  );
}

/** Prevent changelog markup, accidental mentions and extra destinations in a public post. */
function plain(line) {
  return line
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(?:https?:\/\/|www\.)[^`\s]+|[^`\s]*[@＠][^`\s]*/gi, '')
    .split('`')
    .map(addresses)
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

/** UTF-8 byte length conservatively bounds X's weight for text outside links, including emoji. */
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

/** Keep the version and every destination intact even if the first highlight needs trimming. */
export function announcement(markdown, tag) {
  const [first, second] = highlights(notesFor(markdown, tag.slice(1)));
  const header = 'Oya Browser ' + tag + '\n\n';
  const footer = ['\n\n', '\nDevs, join Discord ', '\nGitHub '];
  const links = [HOME, DISCORD, RELEASES + '/' + tag];
  const room = LIMIT - Buffer.byteLength(header + footer.join('')) - links.length * LINK_WEIGHT;
  const both = '• ' + first + '\n• ' + second;
  const body = second && Buffer.byteLength(both) <= room ? both : shorten(first, room);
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
