/** The logo is the app icon, drawn once: every page's mark, the tab icon and the dock agree. */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { OyaLogo, OyaWordmark } from '@/components/oya-logo';

afterEach(cleanup);

/** The colours the desktop's icon file writes out, by the names the site has for them. */
const NAMES: Record<string, string> = {
  '#1a1a1a': 'var(--night)',
  '#cdf01e': 'var(--lime)',
  '#f7f5f0': 'var(--ivory)',
};
/** What a drawing is made of: its tile's corner and fill, then each ring's centre, radius and colour, back to front. */
const drawing = (svg: ParentNode) => [
  ...[...svg.querySelectorAll('rect')].map((n) => [n.getAttribute('rx'), n.getAttribute('fill')]),
  ...[...svg.querySelectorAll('circle')].map((n) => ['cx', 'r', 'stroke'].map((name) => n.getAttribute(name))),
];
/** An icon file's drawing, in the site's colour names. */
const file = (name: string) => {
  const host = document.createElement('div');
  host.innerHTML = readFileSync(path.resolve(import.meta.dirname, '../../../..', name), 'utf8');
  return drawing(host).map((part) => part.map((value) => NAMES[value ?? ''] ?? value));
};

it('is the desktop app’s dock icon, on the page and in the tab', () => {
  const { container } = render(<OyaLogo />);
  expect(drawing(container)).toEqual(file('browser/build/dock-icon.svg'));
  expect(file('ui/src/app/icon.svg')).toEqual(file('browser/build/dock-icon.svg'));
});

it('is written "Oya" beside it, in a link home that says whose home it is', () => {
  render(<OyaWordmark href="/dashboard" />);
  const link = screen.getByRole('link', { name: 'Oya Browser home' });
  expect([link.textContent, link.getAttribute('href')]).toEqual(['Oya', '/dashboard']);
});
