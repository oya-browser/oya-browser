/** A visible-copy budget keeps the landing story concise while its technical detail remains available. */
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import Home from '@/app/page';

vi.mock('next/headers', () => ({ headers: async () => new Headers() }));
vi.stubGlobal(
  'IntersectionObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);
vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
afterEach(cleanup);

/** Counts text a reader encounters before opening optional technical disclosures. */
function readingWords(container: HTMLElement) {
  const regions = container.querySelectorAll(
    '[aria-label="From first workflow to ongoing operation"], [aria-labelledby="architecture-h"], #capabilities, #deployment',
  );
  return [...regions].flatMap((region) => {
    const copy = region.cloneNode(true) as HTMLElement;
    copy.querySelectorAll('[hidden]').forEach((node) => node.remove());
    copy
      .querySelectorAll('details:not([open])')
      .forEach((node) => node.replaceChildren(node.querySelector('summary')!.cloneNode(true)));
    const walker = document.createTreeWalker(copy, NodeFilter.SHOW_TEXT),
      text: string[] = [];
    while (walker.nextNode()) text.push(walker.currentNode.textContent ?? '');
    return text.join(' ').trim().split(/\s+/);
  });
}

it('includes the routing diagram in the initial reading budget for maintenance and operations', async () => {
  const { container } = render(await Home());
  const count = readingWords(container).length;
  expect(count).toBeLessThanOrEqual(240);
});

it('shows the four routing layers without repeating tab labels or technical examples', async () => {
  const { container } = render(await Home());
  const diagram = initialCopy(container).querySelector('#control-plane')!;
  expect(diagram.querySelectorAll('h3')).toHaveLength(4);
  expect(diagram.textContent).not.toMatch(/Run work|Set access|Review runs|TypeScript|Policies|EHRs|Other providers/);
});

/** Removes optional depth before checking that material scope is visible on the initial reading path. */
function initialCopy(container: HTMLElement) {
  const copy = container.cloneNode(true) as HTMLElement;
  copy.querySelectorAll('[hidden]').forEach((node) => node.remove());
  copy
    .querySelectorAll('details:not([open])')
    .forEach((node) => node.replaceChildren(node.querySelector('summary')!.cloneNode(true)));
  return copy;
}

it('keeps development, PHI and provider boundaries visible beside the story', async () => {
  const { container } = render(await Home());
  const copy = initialCopy(container);
  for (const phrase of [
    'synthetic data',
    'protected health information (PHI)',
    'Oya Cloud',
    'enterprise edition',
    'Business Associate Agreement (BAA)',
    'Connected providers have different runtime guarantees',
    'HIPAA mode uses Oya’s own browsers',
  ])
    expect(copy.textContent).toContain(phrase);
  for (const paragraph of copy.querySelectorAll(
    '[aria-label="From first workflow to ongoing operation"] p, #capabilities p, #deployment p',
  ))
    expect(paragraph.textContent?.trim().split(/\s+/).length).toBeLessThanOrEqual(60);
});
