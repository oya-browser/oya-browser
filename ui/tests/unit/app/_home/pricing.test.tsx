/** Public plan choices expose their existing costs and navigate without subscribing a visitor. */
import { afterEach, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { Pricing } from '@/app/_home/pricing';
import { FAQ, foundersCall } from '@/app/_home/content';
import { BEST_INFRA } from '@/app/_answers/content';
import { BROWSERBASE, OYA } from '@/app/_answers/compare';
import nextConfig from '../../../../next.config';

afterEach(cleanup);

it('keeps public Oya plan prices consistent without changing a competitor’s published price', () => {
  const answers = [
    FAQ.find(({ q }) => q === 'How much does it cost?')?.a,
    BEST_INFRA.faq?.find(({ q }) => q === 'How much does Oya cost?')?.a,
  ];
  for (const answer of answers) {
    expect(answer).toContain('Starter is $900 a month');
    expect(answer).toContain('Growth is $3,500 a month');
  }
  expect(OYA.cells.price).toContain('$900 a month');
  expect(BROWSERBASE.cells.price).toBe('1 browser hour free; $20 a month for 100 hours');
});

it('shows prices, monthly allowances and additional usage without requiring a disclosure', () => {
  render(<Pricing />);
  for (const [name, price, allowances] of [
    [
      'Free',
      '$0',
      ['500 agent steps a month', '10 CAPTCHA solves to try', '1 cloud browser hour', '1 cloud browser at once'],
    ],
    [
      'Starter',
      '$900',
      [
        '50 cloud browsers at once',
        '100 cloud browser hours',
        '1 GB of proxy',
        '5,000 agent steps',
        '500 CAPTCHA solves',
        'Additional browser hours: $0.25/hour',
      ],
    ],
    [
      'Growth',
      '$3,500',
      [
        '250 cloud browsers at once',
        '500 cloud browser hours',
        '5 GB of proxy',
        '5,000 CAPTCHA solves',
        '50,000 agent steps',
        'Additional browser hours: $0.25/hour',
      ],
    ],
  ] as const) {
    const plan = within(screen.getByRole('article', { name }));
    expect(plan.getByText(price, { exact: false })).toBeTruthy();
    for (const allowance of allowances) expect(plan.getByText(allowance)).toBeTruthy();
  }
  expect(
    screen.getByText(/Paid-plan usage beyond these allowances: \$8\/GB of proxy and \$0.002\/agent step/),
  ).toBeTruthy();
  expect(screen.getByText(/Self-hosting is free up to 5 browsers at once\. For more, you need Starter/)).toBeTruthy();
  expect(
    screen.getByText(
      /a BAA is available on the Growth and Enterprise plans\. Request it and have it signed before you use PHI/,
    ),
  ).toBeTruthy();
  expect(screen.queryByRole('button')).toBeNull();
});

it('promises a BAA and SLA only where they are arranged: none on Starter, on a call for Growth', () => {
  render(<Pricing />);
  expect(within(screen.getByRole('article', { name: 'Starter' })).getByText('No BAA or SLA')).toBeTruthy();
  const growth = within(screen.getByRole('article', { name: 'Growth' }));
  expect(growth.getByText('Set up on a call with the founders: enterprise edition, SLA and BAA')).toBeTruthy();
});

it('uses existing download, dashboard and sales destinations without starting checkout', () => {
  render(<Pricing />);
  expect(screen.getAllByRole('article').map((plan) => plan.getAttribute('aria-labelledby'))).toEqual([
    'plan-Free',
    'plan-Starter',
    'plan-Growth',
    'plan-Enterprise',
  ]);
  const enterprise = within(screen.getByRole('article', { name: 'Enterprise' }));
  expect(enterprise.getByText('Custom', { exact: false })).toBeTruthy();
  expect(enterprise.getByText('More than 250 browsers at once')).toBeTruthy();
  expect(enterprise.getByRole('link', { name: 'Book a meeting' }).getAttribute('href')).toBe(foundersCall);
  for (const [name, href] of [
    ['Download free', '/#download'],
    ['Choose Starter', '/dashboard/billing'],
    ['Choose Growth', '/dashboard/billing'],
    ['Book a meeting', foundersCall],
    ['Review security and compliance', 'https://enterprise.oyabrowser.com/trust'],
  ])
    expect(screen.getByRole('link', { name }).getAttribute('href')).toBe(href);
});

it('does not redirect /pricing away from the dedicated pricing page', async () => {
  const redirects = nextConfig.redirects ? await nextConfig.redirects() : [];
  expect(redirects.find((rule) => rule.source === '/pricing')).toBeUndefined();
});
