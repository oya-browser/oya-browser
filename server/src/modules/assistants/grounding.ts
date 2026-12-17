/**
 * Keeps a reply to the places it was given. After a web search whose first answer came back empty, the model named
 * boxing gyms from memory, with no source, in three of five replies (17 Dec 2026). Asking it not to was not enough, so
 * the names in a reply are checked in code against what this turn really read.
 */

/** Asks for the places a reply puts forward, so they can be looked up in what was read. */
export const LIST_PLACES =
  'List every venue, studio, gym, shop or business the message names. Answer with only a JSON array of the names as written, leaving out any area or description added to them, or [] when it names none.';
/** What a contact gets when the reply still names places nothing read in this turn mentions. */
export const NONE_CONFIRMED =
  'I could not confirm any places for that just now, so I would rather not guess. Could you try a different area or activity, or send me a venue’s website to check?';

/** The names in the model's answer; none when it is not the list asked for. */
export function placesIn(answer: unknown): string[] {
  try {
    const list = JSON.parse(String(answer).replace(/^```(?:json)?|```$/g, ''));
    return Array.isArray(list) ? list.filter((name) => typeof name === 'string') : [];
  } catch {
    return [];
  }
}
/** The words of a text in order, accents and punctuation aside. Pages arrive as JSON, where a new line is written \\n. */
const words = (text: string) =>
  text
    .replace(/\\[nrt]/g, ' ')
    .replace(/&/g, ' and ')
    .normalize('NFD')
    .replace(/\p{M}|['’]/gu, '')
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu) ?? [];
/** The parts of a name such as "Annie Soul - The Dojo", which a page may show apart. */
const parts = (name: string) => name.split(/\s[-–—]\s|[|(),/:]/).filter((part) => words(part).length);
/** A name shorter than this, run together, turns up inside other words by chance. */
const RUN_CHARS = 6;

/** Whether a part of a name stands together in a text's words, spaced or run together. */
function within(given: string[], part: string): boolean {
  const name = words(part);
  const joined = name.join('');
  return (
    ` ${given.join(' ')} `.includes(` ${name.join(' ')} `) ||
    (joined.length >= RUN_CHARS && given.join('').includes(joined))
  );
}

/**
 * The names that appear nowhere in the conversation: the builder's instructions, the contact, the pages read and
 * earlier replies, which were checked when they were sent. A name's words must stand together: "fitness. Your first
 * class" is not Fitness First. "Yoga Kave" counts as read on YogaKave's page.
 * shortcut: a name in another alphabet is let through; compare transliterations when assistants serve such contacts.
 */
export function unread(names: string[], messages): string[] {
  const spoken = messages.filter((m) => !m.tool_calls).map((m) => String(m.content ?? ''));
  const given = words(spoken.join('\n'));
  return names.filter((name) => /\p{Script=Latin}/u.test(name) && !parts(name).every((part) => within(given, part)));
}

/** Sends the reply back once. A user turn, because Gemini moves system messages out of the conversation. */
export const rewrite = (names: string[]) => ({
  role: 'user',
  content: `Nothing you read in this reply mentions ${names.join(', ')}. Write the answer again, naming only places found in the results above, spelled as they are there, and giving each one's web address from there. If none fit, say you could not confirm any just now.`,
});
