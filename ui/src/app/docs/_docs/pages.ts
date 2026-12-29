/**
 * The docs' parts, in page order. The HTML page renders one <section> per
 * part, and each part also has a Markdown twin at /docs/<slug>.md cut from
 * that section, so this list is the one place both read from. A part with a
 * `topic` also has its own HTML page at /docs/<slug>, so a search engine has
 * one page per subject to rank rather than only the single long /docs.
 */

/** What a part's own page is called: what a person searching for the subject would type. */
export interface DocTopic {
  /** The page's title and h1. Longer than the part's `title`, which is only a label. */
  heading: string;
  /** The meta description and the visible first paragraph. */
  description: string;
}

/** One part of the docs. */
export interface DocPage {
  /** Its name in /docs/<slug>.md and on its <section data-doc-page>. */
  slug: string;
  /** Its title, the first line of its Markdown. */
  title: string;
  /** Its own page at /docs/<slug>, when it has one. */
  topic?: DocTopic;
}

/** Every part, in the order the page shows them. */
export const DOC_PAGES: DocPage[] = [
  {
    slug: 'getting-started',
    title: 'Get started',
    topic: {
      heading: 'Getting started: set up, then four tutorials',
      description:
        'Create an account, get your API key and install the SDK. Then connect your Playwright code, record a workflow from the SDK or in the browser, or sign in to a portal.',
    },
  },
  {
    slug: 'mcp',
    title: 'Coding agents',
    topic: {
      heading: 'MCP setup for Claude Code, Cursor and Codex',
      description:
        'Give Claude Code, Codex, Cursor or a chat app a real browser over MCP: on your computer with Oya Desktop, on a server with an API key, or as a connector.',
    },
  },
  {
    slug: 'playbooks',
    title: 'Playbooks',
    topic: {
      heading: 'Playbooks: record once, replay with no model',
      description:
        'Replay a saved task as Playwright code with new inputs and no model. Variables and secrets, repair when a page changes, export and background runs.',
    },
  },
  {
    slug: 'identity',
    title: 'Profiles and logins',
    topic: {
      heading: 'Profiles, logins, CAPTCHA and MFA',
      description:
        'A profile is one identity: its device, its cookies and its logins. Get one by name, store a login and a second factor on it, and choose its device and proxy.',
    },
  },
  {
    slug: 'self-hosting',
    title: 'Self-hosting',
    topic: {
      heading: 'Self-hosting: the whole stack in your network',
      description:
        'Install the Oya stack with Docker, point your SDK or CLI at it, and check the limits and updates of a self-hosted deployment.',
    },
  },
  {
    slug: 'api',
    title: 'Reference',
    topic: {
      heading: 'Reference: REST API, SDKs, CLI and webhooks',
      description:
        'The OpenAPI document and the interactive reference, requests and errors, SDK operations for JavaScript and Python, the CLI, usage and signed webhooks.',
    },
  },
  // No topic page yet: this section says things about other vendors that Oya cannot check, which is fine in a
  // reference but not on a page built to rank. It gets one when the section is rewritten.
  { slug: 'control-plane', title: 'Control plane' },
];

/** A part that has its own page. */
export type DocTopicPage = DocPage & { /** Its page. */ topic: DocTopic };

/** The parts that have their own page at /docs/<slug>, in page order. Derived, so /docs still renders every part. */
export const DOC_TOPICS = DOC_PAGES.filter((page): page is DocTopicPage => page.topic !== undefined);

/** The part a slug names, if any. */
export function docPage(slug: string): DocPage | undefined {
  return DOC_PAGES.find((page) => page.slug === slug);
}

/** The part a slug names, when it has its own page. */
export function docTopic(slug: string): DocTopicPage | undefined {
  return DOC_TOPICS.find((page) => page.slug === slug);
}
