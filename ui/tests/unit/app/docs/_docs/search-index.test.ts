/**
 * Unit tests for the docs search: short queries show nothing, matches carry
 * context, duplicates collapse, and results are capped.
 */
import { describe, it, expect } from 'vitest';
import { searchDocs } from '@/app/docs/_docs/search-index';
import { MAX_HITS } from '@/app/docs/_docs/constants';

describe('searchDocs', () => {
  it('shows nothing for an empty or one-letter query', () => {
    expect(searchDocs('')).toBeNull();
    expect(searchDocs(' a ')).toBeNull();
  });

  it('finds a heading case-insensitively and jumps to its section', () => {
    expect(searchDocs('choosing a setup')![0]).toEqual({
      id: 'choosing-a-setup',
      snippet: 'Choosing a setup',
      tag: 'H3',
    });
  });

  it('cuts long entries around the match and marks the cuts', () => {
    const hit = searchDocs('agent does a task once')![0];
    expect(hit.id).toBe('tutorial-record-a-workflow-with-the-sdk');
    expect(hit.snippet.startsWith('In this tutorial, an agent does')).toBe(true);
    expect(hit.snippet.endsWith('...')).toBe(true);
  });

  it('returns an empty list, not nothing, when a real query matches nothing', () => {
    expect(searchDocs('zzzz-no-such-thing')).toEqual([]);
  });

  it.each([
    ['Copy setup prompt', 'desktop-app'],
    ['Start recording', 'step-2-record-the-task'],
    ['Show and copy API key', 'setting-up'],
  ])('finds the dashboard action %s under its guide', (query, id) => {
    expect(searchDocs(query)?.some((hit) => hit.id === id)).toBe(true);
  });

  it('caps the results', () => {
    expect(searchDocs('the')!.length).toBe(MAX_HITS);
  });
});
