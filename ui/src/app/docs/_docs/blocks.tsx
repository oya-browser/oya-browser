/**
 * The building blocks the docs sections are written in: headings, inline
 * code, code blocks with copy, note and warning boxes, links and tables.
 */
'use client';

import { useState, type PropsWithChildren, type ReactNode } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { Copy, Check } from 'lucide-react';
import SyntaxCode, { type Language } from '@/components/ui/syntax-code';
import { useDocsNav } from './nav';
import { COPIED_RESET_MS, FIGURE_HEIGHT, FIGURE_WIDTH } from './constants';

/** A section heading's props. */
interface HeadingProps extends PropsWithChildren {
  /** The anchor, sidebar and search target. */
  id: string;
  /** The first heading has no rule above it. */
  first?: boolean;
}

/** A section's h2, with the anchor the sidebar and search jump to. */
export function SectionHeading({ id, children, first }: HeadingProps) {
  return (
    <h2
      id={id}
      className={`text-[26px] font-medium tracking-tight text-text mb-5 scroll-mt-28 ${
        first ? 'mt-0' : 'mt-16 pt-10 border-t border-border'
      }`}
    >
      {children}
    </h2>
  );
}

/** A sub-heading's props. */
interface SubHeadingProps extends PropsWithChildren {
  /** The anchor the sidebar and search jump to. */
  id: string;
}

/** A section's h3, with the anchor the sidebar and search jump to. */
export function SubHeading({ id, children }: SubHeadingProps) {
  return (
    <h3 id={id} className="text-base font-semibold mt-6 mb-2 text-text scroll-mt-28">
      {children}
    </h3>
  );
}

/** A topic inside a part: an h3 the sidebar links to. Larger than SubHeading, which sits under it in older parts. */
export function TopicHeading({ id, children }: SubHeadingProps) {
  return (
    <h3 id={id} className="text-[19px] font-semibold mt-10 mb-3 text-text scroll-mt-28">
      {children}
    </h3>
  );
}

/** A step or sub-topic under a TopicHeading: an h4 with an anchor, so a link can land on one step of a tutorial. */
export function StepHeading({ id, children }: SubHeadingProps) {
  return (
    <h4 id={id} className="text-base font-semibold mt-7 mb-2 text-text scroll-mt-28">
      {children}
    </h4>
  );
}

/** The title of a procedure or a list ("To get your API key", "Prerequisites"): bold, with no anchor. */
export function Label({ children }: PropsWithChildren) {
  return <p className="mt-5 mb-2 font-semibold text-text">{children}</p>;
}

/** A bulleted list. */
export function Bullets({ children }: PropsWithChildren) {
  return <ul className="mb-4 list-disc space-y-1.5 pl-6">{children}</ul>;
}

/** The numbered steps of a procedure. */
export function Numbered({ children }: PropsWithChildren) {
  return <ol className="mb-4 list-decimal space-y-2 pl-6">{children}</ol>;
}

/** A screenshot's props. */
interface FigureProps {
  /** Its path under /public. */
  src: string;
  /** What it shows, for a reader who cannot see it; the Markdown twin carries this in its place. */
  alt: string;
}

/** A console screenshot, framed like a code block. Every one is saved at the same size, so nothing shifts as it loads. */
export function Figure({ src, alt }: FigureProps) {
  return (
    <Image
      src={src}
      alt={alt}
      width={FIGURE_WIDTH}
      height={FIGURE_HEIGHT}
      className="my-5 h-auto w-full rounded-xl border border-border"
    />
  );
}

/** Code inside a sentence. */
export function InlineCode({ children }: PropsWithChildren) {
  return <code className="bg-bg-elevated px-1.5 py-0.5 rounded text-sm font-mono text-text-muted">{children}</code>;
}

/** A code block's props. */
interface CodeBlockProps {
  /** The code. */
  children: string;
  /** What it is, shown above it: a file name, a language, "Terminal". */
  label?: string;
  /** Prose to paste, such as a prompt: shown as written, not highlighted as code. */
  plain?: boolean;
  /** The language, when it is one the highlighter cannot guess (Python, TOML). */
  language?: Language;
}

/** A highlighted example with a copy button, and a manual fallback when the clipboard is refused. */
export function CodeBlock({ children, label = 'Example', plain, language }: CodeBlockProps) {
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState(false);
  /** Copies the code; "Copied" shows for a moment. */
  async function copy() {
    try {
      await navigator.clipboard.writeText(children);
      setCopied(true);
      setTimeout(() => setCopied(false), COPIED_RESET_MS);
    } catch {
      setError(true);
    }
  }
  return (
    <div className="my-5 min-w-0 overflow-hidden rounded-xl border border-border bg-bg-card">
      <div data-md="skip" className="flex items-center justify-between border-b border-border px-4 py-2">
        <span className="font-mono text-[11.5px] text-text-dim">{label}</span>
        <button onClick={copy} className="btn-ghost h-7 text-[11px]" aria-label="Copy code">
          {copied ? <Check size={12} /> : <Copy size={12} />} {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre tabIndex={0} className="overflow-x-auto p-5 text-[13.5px] font-mono leading-[1.75]">
        <SyntaxCode code={children} language={plain ? 'plain' : language} />
      </pre>
      {error && (
        <p role="status" className="px-5 pb-3 text-xs text-text-muted">
          Select the code to copy it.
        </p>
      )}
    </div>
  );
}

/** A highlighted aside. */
export function NoteBox({ children }: PropsWithChildren) {
  return (
    <div className="bg-info/10 border border-info/20 rounded-xl p-4 text-[15px] text-info mb-4 leading-relaxed">
      {children}
    </div>
  );
}

/** A caution. */
export function WarnBox({ children }: PropsWithChildren) {
  return (
    <div className="bg-yellow/10 border border-yellow/20 rounded-xl p-4 text-[15px] text-yellow mb-4 leading-relaxed">
      {children}
    </div>
  );
}

/** An inline link's props. */
interface InlineLinkProps extends PropsWithChildren {
  /** Where it goes. */
  href: string;
}

/** A link inside a sentence. */
export function InlineLink({ href, children }: InlineLinkProps) {
  return (
    <Link href={href} className="text-accent hover:text-accent-hover transition-colors">
      {children}
    </Link>
  );
}

/** An in-page link's props. */
interface InlineAnchorProps extends PropsWithChildren {
  /** Goes to the target section. */
  onClick: () => void;
}

/** A link inside a sentence that jumps to another section. */
export function InlineAnchor({ onClick, children }: InlineAnchorProps) {
  return (
    <button onClick={onClick} className="text-accent hover:text-accent-hover transition-colors cursor-pointer">
      {children}
    </button>
  );
}

/** A jump's props. */
interface JumpProps extends PropsWithChildren {
  /** The id of the heading it goes to, in any part of the docs. */
  to: string;
}

/** A link to another part of the docs. On a topic page, where that part is not shown, it opens the full docs there. */
export function Jump({ to, children }: JumpProps) {
  const { navigate } = useDocsNav();
  return <InlineAnchor onClick={() => navigate(to)}>{children}</InlineAnchor>;
}

/** A table's props. */
interface TableProps {
  /** Column headings. */
  headers: string[];
  /** Cells, row by row. */
  rows: ReactNode[][];
}

/** A reference table. */
export function Table({ headers, rows }: TableProps) {
  return (
    <div className="overflow-x-auto mb-4">
      <table className="w-full text-sm">
        <thead>
          <tr>
            {headers.map((h, i) => (
              <th
                key={i}
                className="text-left text-xs font-semibold uppercase tracking-wider text-text-dim py-2 px-3 border-b border-border"
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, ri) => (
            <tr key={ri} className="hover:bg-bg-card/50 transition-colors">
              {row.map((cell, ci) => (
                <td key={ci} className="py-2 px-3 border-b border-border text-[14px] text-text-muted">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** A numbered step's props. */
interface StepProps extends PropsWithChildren {
  /** Its place in the sequence. */
  n: number;
  /** What the step does, in a few words. */
  title: string;
}

/** One numbered step of a walkthrough: the number, the title, then what to do. */
export function Step({ n, title, children }: StepProps) {
  return (
    <div className="docs-step relative pl-11 pb-2">
      <span
        aria-hidden="true"
        className="absolute left-0 top-0 grid h-7 w-7 place-items-center rounded-full border border-border bg-bg-card font-mono text-[12.5px] text-accent"
      >
        {n}
      </span>
      <h3 className="mb-2 text-[17px] font-semibold text-text">{title}</h3>
      {children}
    </div>
  );
}
