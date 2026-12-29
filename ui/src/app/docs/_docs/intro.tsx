/**
 * The top of the docs: what Oya is in one paragraph, and a card for each way a reader arrives: with Playwright
 * code, with a workflow to record from the SDK or in the browser, behind a login, with a coding agent, or self-hosting.
 */
'use client';

import { ArrowUpRight } from 'lucide-react';
import { HERO_CLAIM, HERO_LEAD } from '../../_home/content';
import { useDocsNav } from './nav';
import { InlineLink } from './blocks';

/** [section id, title, description] for each card. */
const CARDS = [
  ['tutorial-connect-your-playwright-code', 'Bring your Playwright code', 'One changed line: connect over CDP'],
  ['tutorial-record-a-workflow-with-the-sdk', 'Record with the SDK', 'Run a task once, replay it with no model'],
  ['tutorial-record-a-workflow-in-the-browser', 'Record in the browser', 'Do the task yourself. No code.'],
  ['tutorial-sign-in-to-a-portal', 'Sign in to a portal', 'Store a login once, start behind it'],
  ['mcp-setup', 'Coding agents', 'Claude Code, Codex, Cursor and chat apps'],
  ['self-hosting', 'Self-hosting', 'Your network, one command'],
];

/** Give coding-agent readers a local setup path before the SDK tutorials. */
function AgentEntryLinks() {
  return (
    <p className="text-[15px] leading-relaxed text-text-muted mb-5">
      Using Claude Code, Codex or Cursor? Read{' '}
      <InlineLink href="/browser-for-claude-code">Oya for coding agents</InlineLink>, or{' '}
      <InlineLink href="#mcp-setup">connect your agent</InlineLink> to Oya Desktop with no account and no key.
    </p>
  );
}

/** The headline, pitch and section cards. */
export function DocsIntro() {
  const { navigate } = useDocsNav();
  return (
    <>
      <div className="mb-5 flex items-center justify-between gap-4">
        <p className="eyebrow text-accent">Oya Browser docs</p>
        <a
          href="/docs.md"
          data-md="skip"
          className="text-[12px] text-text-dim hover:text-text transition-colors"
          title="These docs as Markdown, for AI agents and LLMs"
        >
          View as Markdown
        </a>
      </div>
      <h1 className="text-[38px] sm:text-[48px] leading-[1.1] font-medium tracking-[-.045em] text-text mb-5">
        HIPAA compliant agentic browser
      </h1>
      <p className="docs-lede max-w-xl text-text-muted mb-8">
        {HERO_CLAIM.join(' ')} {HERO_LEAD}
      </p>
      <AgentEntryLinks />
      <div data-md="skip" className="mb-14 grid gap-3 grid-cols-2 lg:grid-cols-3">
        {CARDS.map(([id, title, description]) => (
          <a
            key={id}
            href={'#' + id}
            onClick={(e) => {
              e.preventDefault();
              navigate(id);
            }}
            className="group rounded-xl border border-border bg-bg-card/40 p-4 hover:border-accent"
          >
            <span className="flex items-center justify-between text-[14.5px] font-medium text-text">
              {title}
              <ArrowUpRight size={13} className="text-text-dim group-hover:text-accent" />
            </span>
            <span className="mt-1.5 block text-[13px] leading-snug text-text-dim">{description}</span>
          </a>
        ))}
      </div>
    </>
  );
}
