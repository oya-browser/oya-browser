/**
 * Docs: coding agents. Covers connecting Claude Code, Codex, Cursor or a chat app to Oya over MCP, on a computer, on a server, or as a connector.
 */
'use client';

import type { ReactNode } from 'react';
import {
  CodeBlock,
  InlineCode,
  InlineLink,
  NoteBox,
  WarnBox,
  SectionHeading,
  TopicHeading,
  Label,
  Bullets,
  Numbered,
  Figure,
  Jump,
  Table,
} from '../_docs/blocks';

/** The rows of a table in the "Choosing a setup" section. */
const CHOOSING_A_SETUP_ROWS: ReactNode[][] = [
  [
    'Your computer',
    <span key="0-1">
      Oya Desktop and its <strong>Connect</strong> button
    </span>,
    'Nothing. No account and no key.',
  ],
  [
    'A server, a container, or CI',
    <span key="1-1">
      Oya Cloud at <InlineCode>https://oyabrowser.com/mcp/pool</InlineCode>
    </span>,
    'An Oya API key',
  ],
  [
    'claude.ai, Claude Desktop, ChatGPT',
    'The same URL, added as a custom connector',
    'An Oya account. You sign in when asked.',
  ],
];

/** A sample in the "Connecting an agent on your computer" section. */
const CONNECTING_AN_AGENT_ON_YOUR_COMPUTER_CODE = `Using Oya only, open https://news.ycombinator.com and read me the top three titles.`;

/** A sample in the "Connecting an agent on a server, in a container, or in CI" section. */
const CONNECTING_AN_AGENT_ON_A_SERVER_IN_A_CONTAINER_OR_IN_CI_CODE = `claude mcp add --transport http oya https://oyabrowser.com/mcp/pool \\
  --header "Authorization: Bearer $OYA_API_KEY"`;

/** A sample in the "Connecting an agent on a server, in a container, or in CI" section. */
const CONNECTING_AN_AGENT_ON_A_SERVER_IN_A_CONTAINER_OR_IN_CI_CODE_2 = `[mcp_servers.oya-browser]
url = "https://oyabrowser.com/mcp/pool"
http_headers = { Authorization = "Bearer YOUR_API_KEY" }`;

/** A sample in the "Connecting an agent on a server, in a container, or in CI" section. */
const CONNECTING_AN_AGENT_ON_A_SERVER_IN_A_CONTAINER_OR_IN_CI_CODE_3 = `{
  "mcpServers": {
    "oya-browser": {
      "url": "https://oyabrowser.com/mcp/pool",
      "transport": "streamable-http",
      "headers": { "Authorization": "Bearer YOUR_API_KEY" }
    }
  }
}`;

/** A sample in the "Connecting an agent on a server, in a container, or in CI" section. */
const CONNECTING_AN_AGENT_ON_A_SERVER_IN_A_CONTAINER_OR_IN_CI_CODE_4 = `Open https://example.com in Oya and tell me the page title.`;

/** A sample in the "Connecting an agent on a server, in a container, or in CI" section. */
const CONNECTING_AN_AGENT_ON_A_SERVER_IN_A_CONTAINER_OR_IN_CI_CODE_5 = `npx @oya-ai/cli ls
npx @oya-ai/cli rm <browser-id>`;

/** The rows of a table in the "What the agent can do" section. */
const WHAT_THE_AGENT_CAN_DO_ROWS: ReactNode[][] = [
  [<InlineCode key="0-0">open_tab</InlineCode>, 'Opens a new tab on a URL. The agent works in its own tab.'],
  [
    <InlineCode key="1-0">analyze_page</InlineCode>,
    'Returns the content of the page, and every interactive element with an ID.',
  ],
  [
    <span key="2-0">
      <InlineCode>click</InlineCode>, <InlineCode>type</InlineCode>
    </span>,
    'Clicks an element, or types into an input, by its ID.',
  ],
  [
    <span key="3-0">
      <InlineCode>navigate</InlineCode>, <InlineCode>scroll</InlineCode>, <InlineCode>press_key</InlineCode>
    </span>,
    'Loads a URL, scrolls the page, or presses a key such as Enter.',
  ],
  [<InlineCode key="4-0">screenshot</InlineCode>, 'Returns an image of the visible tab.'],
  [<InlineCode key="5-0">wait_for</InlineCode>, 'Waits until some text shows, or the network is quiet.'],
];

/** The "Getting started with coding agents" section. */
function GettingStartedWithCodingAgents() {
  return (
    <>
      <SectionHeading id="mcp-setup">Getting started with coding agents</SectionHeading>
      <p className="mb-3">
        You can give Claude Code, Codex, Cursor or a chat app a real browser through the Model Context Protocol (MCP).
        This topic shows how to connect an agent to Oya in each place an agent can run.
      </p>
    </>
  );
}

/** The "Getting started with coding agents" section, continued. */
function GettingStartedWithCodingAgentsPart2() {
  return (
    <>
      <Label>Topics</Label>
      <Bullets>
        <li>
          <InlineLink href="#choosing-a-setup">Choosing a setup</InlineLink>
        </li>
        <li>
          <InlineLink href="#desktop-app">Connecting an agent on your computer</InlineLink>
        </li>
        <li>
          <InlineLink href="#cloud-mcp">Connecting an agent on a server, in a container, or in CI</InlineLink>
        </li>
        <li>
          <InlineLink href="#chat">Connecting claude.ai, Claude Desktop or ChatGPT</InlineLink>
        </li>
        <li>
          <InlineLink href="#what-the-agent-can-do">What the agent can do</InlineLink>
        </li>
        <li>
          <InlineLink href="#mcp-next-steps">Next steps</InlineLink>
        </li>
      </Bullets>
    </>
  );
}

/** The "Choosing a setup" section. */
function ChoosingASetup() {
  return (
    <>
      <TopicHeading id="choosing-a-setup">Choosing a setup</TopicHeading>
      <Table headers={['Where the agent runs', 'Use', 'Requires']} rows={CHOOSING_A_SETUP_ROWS} />
    </>
  );
}

/** The "Connecting an agent on your computer" section. */
function ConnectingAnAgentOnYourComputer() {
  return (
    <>
      <TopicHeading id="desktop-app">Connecting an agent on your computer</TopicHeading>
      <Label>Prerequisites</Label>
      <Bullets>
        <li>A Mac or a Windows PC.</li>
        <li>Claude Code, Codex, Cursor or VS Code.</li>
      </Bullets>
      <Label>To connect an agent on your computer</Label>
      <Numbered>
        <li>
          <InlineLink href="https://oyabrowser.com/#download">Download</InlineLink> Oya Desktop, install it, and finish
          the welcome screen.
        </li>
        <li>
          In the footer of the Oya window, choose <strong>Connect</strong> next to your agent. Oya adds an MCP server
          named <InlineCode>oya-browser</InlineCode>, at <InlineCode>http://127.0.0.1:47321/mcp</InlineCode>, to the
          configuration of that agent. Oya keeps the token in the keychain of the operating system.
        </li>
        <li>
          Start a new session in your agent. The <InlineCode>oya-browser</InlineCode> tools appear only in sessions that
          start after you choose <strong>Connect</strong>.
        </li>
        <li>
          Enter the following prompt.
          <CodeBlock label="Prompt" plain>
            {CONNECTING_AN_AGENT_ON_YOUR_COMPUTER_CODE}
          </CodeBlock>
        </li>
      </Numbered>
    </>
  );
}

/** The "Connecting an agent on your computer" section, continued. */
function ConnectingAnAgentOnYourComputerPart2() {
  return (
    <>
      <p className="mb-3">
        A tab opens in Oya, marked as the tab of the agent, and the agent answers with three titles. Your other tabs are
        not touched. You can take control at any time.
      </p>
      <NoteBox>
        <strong>Note</strong> To have the agent do the installation for you, choose <strong>Copy setup prompt</strong>{' '}
        on the <strong>Home</strong> page of the console, and paste the prompt into Claude Code or Codex.
      </NoteBox>
      <Figure
        src="/docs/console-home.png"
        alt={
          'The Home page of the Oya console. The Connect your desktop browser card holds the setup prompt and the Copy setup prompt button.'
        }
      />
    </>
  );
}

/** The "Connecting an agent on a server, in a container, or in CI" section. */
function ConnectingAnAgentOnAServerInAContainerOrInCi() {
  return (
    <>
      <TopicHeading id="cloud-mcp">Connecting an agent on a server, in a container, or in CI</TopicHeading>
      <Label>Prerequisites</Label>
      <Bullets>
        <li>
          The project API key, in the <InlineCode>OYA_API_KEY</InlineCode> environment variable. To copy the key, choose{' '}
          <strong>Show and copy API key</strong> on the <strong>Home</strong> page of the console.
        </li>
      </Bullets>
      <Label>To add the MCP server (Claude Code)</Label>
      <CodeBlock label="Terminal">{CONNECTING_AN_AGENT_ON_A_SERVER_IN_A_CONTAINER_OR_IN_CI_CODE}</CodeBlock>
      <Label>To add the MCP server (Codex)</Label>
      <p className="mb-3">
        Add the following to <InlineCode>~/.codex/config.toml</InlineCode>.
      </p>
      <CodeBlock label="TOML" language="toml">
        {CONNECTING_AN_AGENT_ON_A_SERVER_IN_A_CONTAINER_OR_IN_CI_CODE_2}
      </CodeBlock>
      <Label>To add the MCP server (Cursor)</Label>
      <p className="mb-3">
        Add the following to <InlineCode>.cursor/mcp.json</InlineCode>.
      </p>
      <CodeBlock label="JSON">{CONNECTING_AN_AGENT_ON_A_SERVER_IN_A_CONTAINER_OR_IN_CI_CODE_3}</CodeBlock>
      <Label>To test the connection</Label>
      <p className="mb-3">Enter the following prompt.</p>
      <CodeBlock label="Prompt" plain>
        {CONNECTING_AN_AGENT_ON_A_SERVER_IN_A_CONTAINER_OR_IN_CI_CODE_4}
      </CodeBlock>
    </>
  );
}

/** The "Connecting an agent on a server, in a container, or in CI" section, continued. */
function ConnectingAnAgentOnAServerInAContainerOrInCiPart2() {
  return (
    <>
      <p className="mb-3">
        The agent starts a cloud browser, opens the page, and answers <InlineCode>Example Domain</InlineCode>. With an
        API key, the endpoint offers 33 tools.
      </p>
      <Label>To clean up</Label>
      <WarnBox>
        <strong>Important</strong> A cloud browser that the agent started keeps running, and is billed, until it is
        stopped.
      </WarnBox>
      <p className="mb-3">Ask the agent to stop the browser, or run the following commands.</p>
      <CodeBlock label="Terminal">{CONNECTING_AN_AGENT_ON_A_SERVER_IN_A_CONTAINER_OR_IN_CI_CODE_5}</CodeBlock>
    </>
  );
}

/** The "Connecting claude.ai, Claude Desktop or ChatGPT" section. */
function ConnectingClaudeAiClaudeDesktopOrChatgpt() {
  return (
    <>
      <TopicHeading id="chat">Connecting claude.ai, Claude Desktop or ChatGPT</TopicHeading>
      <Label>Prerequisites</Label>
      <Bullets>
        <li>An Oya account.</li>
        <li>In ChatGPT, developer mode turned on.</li>
      </Bullets>
      <Label>To add Oya as a connector</Label>
      <Numbered>
        <li>
          In your chat app, add a custom connector with the URL <InlineCode>https://oyabrowser.com/mcp/pool</InlineCode>
          .
        </li>
        <li>Sign in to Oya when asked, and allow the connection. If you have more than one project, choose one.</li>
        <li>
          Turn the connector on in a chat, and ask it to open a site. The browser starts by itself. Your app asks you to
          approve each tool the first time the tool is used.
        </li>
      </Numbered>
    </>
  );
}

/** The "Connecting claude.ai, Claude Desktop or ChatGPT" section, continued. */
function ConnectingClaudeAiClaudeDesktopOrChatgptPart2() {
  return (
    <>
      <p className="mb-3">
        The connector offers 10 tools, 4 of which only read. Your chat plan pays for the model. Oya provides the
        browser.
      </p>
      <Label>To clean up</Label>
      <p className="mb-3">
        Revoke the credential of the connection on the <strong>Settings</strong> page of the project.
      </p>
    </>
  );
}

/** The "What the agent can do" section. */
function WhatTheAgentCanDo() {
  return (
    <>
      <TopicHeading id="what-the-agent-can-do">What the agent can do</TopicHeading>
      <p className="mb-3">A connected agent reads and controls a page with a small set of tools.</p>
      <Table headers={['Tool', 'Description']} rows={WHAT_THE_AGENT_CAN_DO_ROWS} />
      <p className="mb-3">
        Your agent lists the tools that it has when it connects. An agent can switch to and close only the tabs that it
        opened.
      </p>
    </>
  );
}

/** The "Next steps" section. */
function NextSteps() {
  return (
    <>
      <TopicHeading id="mcp-next-steps">Next steps</TopicHeading>
      <Bullets>
        <li>
          To have the agent arrive signed in, see <Jump to="personas">Working with profiles</Jump>.
        </li>
      </Bullets>
    </>
  );
}

/** The Coding agents part of the docs. */
export function CodingAgentsDocs() {
  return (
    <>
      <GettingStartedWithCodingAgents />
      <GettingStartedWithCodingAgentsPart2 />
      <ChoosingASetup />
      <ConnectingAnAgentOnYourComputer />
      <ConnectingAnAgentOnYourComputerPart2 />
      <ConnectingAnAgentOnAServerInAContainerOrInCi />
      <ConnectingAnAgentOnAServerInAContainerOrInCiPart2 />
      <ConnectingClaudeAiClaudeDesktopOrChatgpt />
      <ConnectingClaudeAiClaudeDesktopOrChatgptPart2 />
      <WhatTheAgentCanDo />
      <NextSteps />
    </>
  );
}
