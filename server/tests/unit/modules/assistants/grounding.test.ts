/** A reply may name only places this conversation mentions. */
import assert from 'node:assert/strict';
import { it } from 'node:test';
import { placesIn, unread } from '../../../../src/modules/assistants/grounding.ts';

/** A page as the model receives it: JSON, so its line breaks are escaped. */
const page = (text: string) => [{ role: 'user', content: JSON.stringify({ text }) }];

it('finds a name at the start of a line on a page', () => {
  assert.deepEqual(unread(['Flex Studio'], page('Welcome\nFlex Studio\nBath')), []);
});
it('treats a spaced, accented or punctuated name as the same place', () => {
  assert.deepEqual(unread(['Yoga Kave', 'Café Gym', "Miguel's"], page('YogaKave, Cafe Gym and Miguel’s')), []);
});
it('reports a name nothing mentions', () => {
  assert.deepEqual(unread(['KO Gym', 'FighterFit'], page('FighterFit Boxing Gym')), ['KO Gym']);
});
it('does not build a chain’s name out of words that stand apart', () => {
  const prose = 'Boxing for fitness. Your first class is free. Third party cookies. Our studio space.';
  assert.deepEqual(unread(['Fitness First', 'Third Space'], page(prose)), ['Fitness First', 'Third Space']);
});
it('finds the two halves of a name a page shows apart', () => {
  assert.deepEqual(unread(['Annie Soul - The Dojo', 'Smith & Co'], page('The Dojo\\nAnnie Soul, Smith and Co')), []);
});
it('does not take the model’s own plan to look for a place as having read it', () => {
  const plan = { role: 'assistant', content: 'Let me check KO Gym', tool_calls: [{}] };
  assert.deepEqual(unread(['KO Gym'], [plan]), ['KO Gym']);
});
it('lets a name in another alphabet through, since the page spells it differently', () => {
  assert.deepEqual(unread(['جيم بوكس'], page('Gymbox')), []);
});
it('accepts names the builder or an earlier reply gave', () => {
  const messages = [
    { role: 'system', content: 'Send members to Fitness Shopper.' },
    { role: 'assistant', content: 'Try Annie Soul.' },
  ];
  assert.deepEqual(unread(['Fitness Shopper', 'Annie Soul'], messages), []);
});
it('reads the names from a plain or fenced list, and none from anything else', () => {
  assert.deepEqual(placesIn('["A"]'), ['A']);
  assert.deepEqual(placesIn('```json\n["A", 3]\n```'), ['A']);
  assert.deepEqual(placesIn('No places.'), []);
  assert.deepEqual(placesIn(undefined), []);
});
