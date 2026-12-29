/** Public plan details restate the existing FAQ and billing allowances without changing billing. */
import { FAQ, foundersCall } from './content';
import type { QA } from '@/lib/site';

/** One visible plan gives visitors a price, allowance and honest next step. */
export interface PublicPlan {
  /** The billing plan's public name. */
  name: string;
  /** The existing monthly price, shown as published. */
  price: string;
  /** The unit or commitment accompanying the price. */
  period: string;
  /** The work this plan helps a visitor start. */
  description: string;
  /** Monthly usage allowances and any published browser-hour overage. */
  includes: string[];
  /** A navigation action, never a direct subscription. */
  action: string;
  /** Where the visitor can evaluate or begin using the plan. */
  href: string;
}

/** Prices and overages retain the existing public FAQ and previously published per-plan mapping. */
export const PUBLIC_PLANS: PublicPlan[] = [
  {
    name: 'Free',
    price: '$0',
    period: 'to start',
    description: 'Try your first task on desktop.',
    includes: [
      'Free desktop app',
      '500 agent steps a month',
      '10 CAPTCHA solves to try',
      '1 cloud browser hour',
      '1 cloud browser at once',
      '5 self-hosted browsers at once',
    ],
    action: 'Download free',
    href: '/#download',
  },
  {
    name: 'Starter',
    price: '$900',
    period: '/month',
    description: 'Run workflows in the cloud or on your own servers.',
    includes: [
      '50 cloud browsers at once',
      'Self-hosted license: 50 browsers at once, community edition',
      '100 cloud browser hours',
      '1 GB of proxy',
      '5,000 agent steps',
      '500 CAPTCHA solves',
      'Additional browser hours: $0.25/hour',
      'No BAA or SLA',
    ],
    action: 'Choose Starter',
    href: '/dashboard/billing',
  },
  {
    name: 'Growth',
    price: '$3,500',
    period: '/month',
    description: 'For healthcare teams and larger workloads.',
    includes: [
      '250 cloud browsers at once',
      'Self-hosted license: 250 browsers at once',
      '500 cloud browser hours',
      '5 GB of proxy',
      '50,000 agent steps',
      '5,000 CAPTCHA solves',
      'Additional browser hours: $0.25/hour',
      'Set up on a call with the founders: enterprise edition, SLA and BAA',
    ],
    action: 'Choose Growth',
    href: '/dashboard/billing',
  },
  {
    name: 'Enterprise',
    price: 'Custom',
    period: 'pricing',
    description: 'For more than 250 browsers at once.',
    includes: ['More than 250 browsers at once', 'BAA on request, signed before you use PHI', 'SLA, terms in contract'],
    action: 'Book a meeting',
    href: foundersCall,
  },
];

/** Shared usage charges apply only to paid plans after their included allowances. */
export const PAID_USAGE_NOTE = 'Paid-plan usage beyond these allowances: $8/GB of proxy and $0.002/agent step.';

/** Who a BAA covers, said the same way everywhere: paying is not the same as having one signed. */
export const BAA_NOTE =
  'On Oya Cloud, a BAA is available on the Growth and Enterprise plans. Request it and have it signed before you use PHI; paying for a plan doesn’t put one in place.';

/** Pricing and compliance questions shown on /pricing, in buyer order, reused verbatim from the home FAQ. */
const PRICING_FAQ_ORDER = [
  'How much does it cost?',
  'Can we host it ourselves?',
  'Do you sign a BAA?',
  'Can it touch PHI?',
];

/** The pricing page's always-visible FAQ items, derived from the landing FAQ so the two pages never drift. */
export const PRICING_FAQ: QA[] = PRICING_FAQ_ORDER.map((question) => FAQ.find(({ q }) => q === question)).filter(
  (item): item is QA => item !== undefined,
);
