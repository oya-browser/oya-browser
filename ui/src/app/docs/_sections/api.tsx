/**
 * Docs: reference. Covers the OpenAPI document and interactive reference, requests and errors, SDK operations, the Python SDK, the CLI, usage and webhooks.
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
  StepHeading,
  Label,
  Bullets,
  Numbered,
  Figure,
  Table,
} from '../_docs/blocks';

/** The rows of a table in the "OpenAPI document and interactive reference" section. */
const OPENAPI_DOCUMENT_AND_INTERACTIVE_REFERENCE_ROWS: ReactNode[][] = [
  [
    'Interactive reference',
    <span key="0-1">
      <InlineLink href="/docs/api/reference">https://oyabrowser.com/docs/api/reference</InlineLink>
    </span>,
  ],
  [
    'OpenAPI 3.0.3 document',
    <span key="1-1">
      <InlineLink href="https://oyabrowser.com/openapi.json">https://oyabrowser.com/openapi.json</InlineLink>
    </span>,
  ],
];

/** A sample in the "Making requests" section. */
const MAKING_REQUESTS_CODE = `https://oyabrowser.com`;

/** A sample in the "Making requests" section. */
const MAKING_REQUESTS_CODE_2 = `curl https://oyabrowser.com/api/browsers \\
  -H "Authorization: Bearer $OYA_API_KEY"`;

/** The rows of a table in the "Making requests" section. */
const MAKING_REQUESTS_ROWS: ReactNode[][] = [
  [
    'CDP',
    <InlineCode key="0-1">wss://oyabrowser.com/connect</InlineCode>,
    'Playwright, Puppeteer, Stagehand and browser-use.',
  ],
  ['MCP', <InlineCode key="1-1">https://oyabrowser.com/mcp</InlineCode>, 'Coding agents and chat clients.'],
];

/** A sample in the "Errors" section. */
const ERRORS_CODE = `{ "error": "Profile names are 1-100 characters", "code": "invalid_request" }`;

/** The rows of a table in the "Errors" section. */
const ERRORS_ROWS: ReactNode[][] = [
  ['400', 'The request is not valid.'],
  ['401', 'The API key is missing or not valid.'],
  ['403', 'The credential is not allowed to do this.'],
  ['404', 'The resource does not exist in this project.'],
  ['409', 'The request conflicts with the current state.'],
  ['429', 'A rate limit, quota or concurrency cap was reached.'],
  ['504', 'A browser did not become ready in time.'],
];

/** The rows of a table in the "SDK operations" section. */
const SDK_OPERATIONS_ROWS: ReactNode[][] = [
  [
    <InlineCode key="0-0">start(options)</InlineCode>,
    'Starts a browser and waits until it can take commands. See Reference.',
  ],
  [<InlineCode key="1-0">get(id)</InlineCode>, 'Gets a browser that is already running.'],
  [<InlineCode key="2-0">list()</InlineCode>, 'Lists the browsers of the project.'],
  [
    <InlineCode key="3-0">stop(ids)</InlineCode>,
    <span key="3-1">
      Stops the listed browsers, or every browser with <InlineCode>{'"all"'}</InlineCode>.
    </span>,
  ],
  [<InlineCode key="4-0">stopAll()</InlineCode>, 'Stops every browser and returns how many stopped.'],
];

/** The rows of a table in the "SDK operations" section. */
const SDK_OPERATIONS_ROWS_2: ReactNode[][] = [
  [<InlineCode key="0-0">goto(url)</InlineCode>, 'Opens a page.'],
  [
    <InlineCode key="1-0">{'ask(prompt, { data, secrets })'}</InlineCode>,
    "Does a task described in words, using the project's model.",
  ],
  [
    <InlineCode key="2-0">extract(prompt, schema)</InlineCode>,
    'Does a task and returns data in the shape of a JSON schema.',
  ],
  [
    <InlineCode key="3-0">toPlaybook(name)</InlineCode>,
    <span key="3-1">
      Saves the last <InlineCode>ask</InlineCode> as a playbook.
    </span>,
  ],
  [<InlineCode key="4-0">play(name, data, options)</InlineCode>, 'Replays a playbook with no model.'],
  [
    <InlineCode key="5-0">submit(task, options)</InlineCode>,
    'Starts a prompt or a playbook in the background and reports through callbacks.',
  ],
  [<InlineCode key="6-0">analyze(options)</InlineCode>, 'Returns the page as text, with numbered elements to act on.'],
  [<InlineCode key="7-0">elements()</InlineCode>, 'Returns the visible elements.'],
  [
    <span key="8-0">
      <InlineCode>click(elementId)</InlineCode>, <InlineCode>type(elementId, text)</InlineCode>,{' '}
      <InlineCode>pressKey(key)</InlineCode>
    </span>,
    <span key="8-1">
      Acts on an element from <InlineCode>analyze</InlineCode>.
    </span>,
  ],
  [
    <span key="9-0">
      <InlineCode>scroll(direction, amount, at)</InlineCode>, <InlineCode>waitFor(selector, timeout)</InlineCode>
    </span>,
    'Scrolls, or waits for a selector.',
  ],
  [
    <InlineCode key="10-0">handleDialog(accept, promptText)</InlineCode>,
    <span key="10-1">
      Answers a <InlineCode>confirm</InlineCode> or <InlineCode>prompt</InlineCode> dialog.
    </span>,
  ],
  [<InlineCode key="11-0">screenshot()</InlineCode>, 'Returns the page as a data URL.'],
  [
    <span key="12-0">
      <InlineCode>url()</InlineCode>, <InlineCode>tabs()</InlineCode>, <InlineCode>openTab(url)</InlineCode>,{' '}
      <InlineCode>switchTab(id)</InlineCode>, <InlineCode>closeTab(id)</InlineCode>
    </span>,
    'Reads and manages tabs.',
  ],
  [
    <span key="13-0">
      <InlineCode>solveCaptcha()</InlineCode>, <InlineCode>completeMfa()</InlineCode>
    </span>,
    'Clears a CAPTCHA, or answers a second-factor prompt.',
  ],
  [
    <span key="14-0">
      <InlineCode>liveViewUrl()</InlineCode>, <InlineCode>liveStreamUrl()</InlineCode>
    </span>,
    'Returns the console address of the live view, or a stream address for your own UI.',
  ],
  [
    <span key="15-0">
      <InlineCode>{'shareUrl({ control, expiresInSeconds })'}</InlineCode>, <InlineCode>revokeShare(id)</InlineCode>
    </span>,
    'Creates or revokes a link to the live view.',
  ],
  [<InlineCode key="16-0">status()</InlineCode>, 'Returns counters, health and the last 50 actions.'],
  [<InlineCode key="17-0">stop()</InlineCode>, 'Stops the browser and ends billing.'],
];

/** The rows of a table in the "SDK operations" section. */
const SDK_OPERATIONS_ROWS_3: ReactNode[][] = [
  [<InlineCode key="0-0">use(name)</InlineCode>, 'Returns the profile with this name, and creates it the first time.'],
  [
    <span key="1-0">
      <InlineCode>list()</InlineCode>, <InlineCode>get(id)</InlineCode>
    </span>,
    'Lists profiles, or gets one.',
  ],
  [
    <span key="2-0">
      <InlineCode>create(options)</InlineCode>, <InlineCode>update(id, changes)</InlineCode>,{' '}
      <InlineCode>clone(id)</InlineCode>, <InlineCode>remove(id)</InlineCode>
    </span>,
    'Creates, changes, copies or deletes a profile.',
  ],
  [
    <span key="3-0">
      <InlineCode>preview(prefs)</InlineCode>, <InlineCode>options()</InlineCode>
    </span>,
    'Shows the device a set of choices would produce, and the choices available.',
  ],
  [
    <span key="4-0">
      <InlineCode>setCredentials(id, config)</InlineCode>, <InlineCode>credentials(id)</InlineCode>,{' '}
      <InlineCode>clearCredentials(id, domain)</InlineCode>
    </span>,
    'Stores, lists or removes a site login.',
  ],
  [
    <span key="5-0">
      <InlineCode>setMfa(id, config)</InlineCode>, <InlineCode>clearMfa(id, domain)</InlineCode>
    </span>,
    'Stores or removes a second factor.',
  ],
  [
    <span key="6-0">
      <InlineCode>cookies(id, format)</InlineCode>, <InlineCode>importCookies(id, list)</InlineCode>,{' '}
      <InlineCode>copyCookies(from, to)</InlineCode>, <InlineCode>clearCookies(id)</InlineCode>
    </span>,
    'Reads, merges, copies or clears cookies.',
  ],
  [<InlineCode key="7-0">pinProxy(id, proxyId)</InlineCode>, 'Pins the profile to one proxy.'],
];

/** The rows of a table in the "SDK operations" section. */
const SDK_OPERATIONS_ROWS_4: ReactNode[][] = [
  [
    <span key="0-0">
      <InlineCode>list()</InlineCode>, <InlineCode>{'get(name, { language })'}</InlineCode>
    </span>,
    'Lists playbooks, or gets one with its Playwright code.',
  ],
  [<InlineCode key="1-0">remove(name)</InlineCode>, 'Deletes a playbook and its draft.'],
  [<InlineCode key="2-0">promote(name)</InlineCode>, 'Replaces a playbook with the draft that a healed replay saved.'],
  [
    <span key="3-0">
      <InlineCode>export(name)</InlineCode>, <InlineCode>{'import(doc, { name, overwrite })'}</InlineCode>
    </span>,
    'Moves a playbook between projects.',
  ],
];

/** The rows of a table in the "SDK operations" section. */
const SDK_OPERATIONS_ROWS_5: ReactNode[][] = [
  [
    <span key="0-0">
      <InlineCode>list()</InlineCode>, <InlineCode>create(proxy)</InlineCode>, <InlineCode>remove(id)</InlineCode>
    </span>,
    'Lists, adds or removes a proxy.',
  ],
  [<InlineCode key="1-0">check()</InlineCode>, 'Dials each proxy and reports its exit IP address.'],
];

/** The rows of a table in the "Choosing where a browser runs" section. */
const CHOOSING_WHERE_A_BROWSER_RUNS_ROWS: ReactNode[][] = [
  [<InlineCode key="0-0">oya-cloud</InlineCode>, 'A browser on Oya Cloud.'],
  [<InlineCode key="1-0">oya-selfhosted</InlineCode>, 'A browser worker in your own deployment.'],
  [
    <span key="2-0">
      <InlineCode>browserbase</InlineCode>, <InlineCode>steel</InlineCode>, <InlineCode>anchor</InlineCode>,{' '}
      <InlineCode>browseruse</InlineCode>
    </span>,
    'A browser at that vendor. Requires your key for that vendor.',
  ],
  [
    <InlineCode key="3-0">cdp</InlineCode>,
    <span key="3-1">
      Your own Chrome. Requires <InlineCode>wsUrl</InlineCode>.
    </span>,
  ],
];

/** A sample in the "Attaching to a running browser" section. */
const ATTACHING_TO_A_RUNNING_BROWSER_CODE = `const browser = await oya.browser.get("<browser-id>");`;

/** A sample in the "Attaching to a running browser" section. */
const ATTACHING_TO_A_RUNNING_BROWSER_CODE_2 = `const cdp = await chromium.connectOverCDP("wss://oyabrowser.com/connect?browser=<browser-id>", {
  headers: { Authorization: "Bearer " + process.env.OYA_API_KEY },
});`;

/** A sample in the "Oya SDK for Python" section. */
const OYA_SDK_FOR_PYTHON_CODE = `pip install oya-browser`;

/** The rows of a table in the "Oya SDK for Python" section. */
const OYA_SDK_FOR_PYTHON_ROWS: ReactNode[][] = [
  [
    'Playwright',
    <InlineCode key="0-1">{'pip install "oya-browser[playwright]"'}</InlineCode>,
    'Running a playbook on your own Playwright page.',
  ],
  [
    'browser-use',
    <InlineCode key="1-1">{'pip install "oya-browser[browser-use]"'}</InlineCode>,
    <span key="1-2">
      <InlineCode>browser.for_browser_use()</InlineCode>. Requires Python 3.11 or later.
    </span>,
  ],
];

/** A sample in the "Oya SDK for Python" section. */
const OYA_SDK_FOR_PYTHON_CODE_2 = `from oya_browser import Oya

oya = Oya()
with oya.browser.start(provider="oya-cloud") as browser:
    browser.goto("https://example.com")
    for tab in browser.tabs():
        print(tab["title"], tab["url"])`;

/** A sample in the "Oya SDK for Python" section. */
const OYA_SDK_FOR_PYTHON_CODE_3 = `python first.py`;

/** A sample in the "Oya SDK for Python" section. */
const OYA_SDK_FOR_PYTHON_CODE_4 = `Example Domain https://example.com/`;

/** A sample in the "Oya SDK for Python" section. */
const OYA_SDK_FOR_PYTHON_CODE_5 = `import asyncio
from oya_browser import AsyncOya

async def main():
    oya = AsyncOya()
    async with await oya.browser.start(provider="oya-cloud") as browser:
        await browser.goto("https://example.com")
        print(await browser.url())
    await oya.aclose()

asyncio.run(main())`;

/** The rows of a table in the "Oya SDK for Python" section. */
const OYA_SDK_FOR_PYTHON_ROWS_2: ReactNode[][] = [
  [
    <span key="0-0">
      <InlineCode>camelCase</InlineCode> names, such as <InlineCode>toPlaybook</InlineCode> and{' '}
      <InlineCode>setCredentials</InlineCode>
    </span>,
    <span key="0-1">
      <InlineCode>snake_case</InlineCode> names, such as <InlineCode>to_playbook</InlineCode> and{' '}
      <InlineCode>set_credentials</InlineCode>
    </span>,
  ],
  [
    <span key="1-0">
      Options in one object: <InlineCode>{'start({ provider, profile })'}</InlineCode>
    </span>,
    <span key="1-1">
      Keyword arguments: <InlineCode>start(provider=..., profile=...)</InlineCode>
    </span>,
  ],
  [
    <InlineCode key="2-0">{'ask(prompt, { data, secrets })'}</InlineCode>,
    <InlineCode key="2-1">ask(prompt, data=..., secrets=...)</InlineCode>,
  ],
  [
    <InlineCode key="3-0">oya.playbooks.import(doc)</InlineCode>,
    <span key="3-1">
      <InlineCode>oya.playbooks.import_(doc)</InlineCode>, because <InlineCode>import</InlineCode> is a Python keyword
    </span>,
  ],
  [
    <InlineCode key="4-0">waitFor(selector, timeoutMs)</InlineCode>,
    <span key="4-1">
      <InlineCode>wait_for(selector, timeout_s)</InlineCode>. The timeout is in seconds.
    </span>,
  ],
  [
    <InlineCode key="5-0">{'shareUrl({ expiresInSeconds })'}</InlineCode>,
    <InlineCode key="5-1">share_url(expires_in_s=...)</InlineCode>,
  ],
  [<InlineCode key="6-0">browser.cdpUrl</InlineCode>, <InlineCode key="6-1">browser.cdp_url</InlineCode>],
  [
    'Results are typed objects',
    <span key="7-1">
      Results are dictionaries: <InlineCode>{'tab["title"]'}</InlineCode>
    </span>,
  ],
  [
    <span key="8-0">
      <InlineCode>try</InlineCode> and <InlineCode>finally</InlineCode> with <InlineCode>browser.stop()</InlineCode>
    </span>,
    <InlineCode key="8-1">with oya.browser.start() as browser:</InlineCode>,
  ],
];

/** A sample in the "Oya CLI" section. */
const OYA_CLI_CODE = `npx @oya-ai/cli <command>`;

/** A sample in the "Oya CLI" section. */
const OYA_CLI_CODE_2 = `npm install -g @oya-ai/cli
oya <command>`;

/** The rows of a table in the "Oya CLI" section. */
const OYA_CLI_ROWS: ReactNode[][] = [
  [<InlineCode key="0-0">{'oya login [--key <key>] [--url <url>]'}</InlineCode>, 'Saves an API key for this machine.'],
  [<InlineCode key="1-0">oya init</InlineCode>, 'Sets your model, your browser provider and your sign-ins.'],
  [
    <InlineCode key="2-0">oya whoami</InlineCode>,
    'Shows which server and which key are in use, and where each came from.',
  ],
];

/** The rows of a table in the "Oya CLI" section. */
const OYA_CLI_ROWS_2: ReactNode[][] = [
  [
    <InlineCode key="0-0">--json</InlineCode>,
    'Prints one JSON document on standard output. Errors are printed as JSON on standard error.',
  ],
  [<InlineCode key="1-0">{'--url <url>'}</InlineCode>, 'The server for this call.'],
  [<InlineCode key="2-0">{'--key <key>'}</InlineCode>, 'The API key for this call.'],
  [<InlineCode key="3-0">--debug</InlineCode>, 'On failure, also prints the status, the response body and the stack.'],
  [<InlineCode key="4-0">--version</InlineCode>, 'Prints the version.'],
];

/** The rows of a table in the "Oya CLI" section. */
const OYA_CLI_ROWS_3: ReactNode[][] = [
  [<InlineCode key="0-0">oya start</InlineCode>, 'Starts a browser and prints its ID.'],
  [
    <InlineCode key="1-0">{'oya goto <url> [--id <id>]'}</InlineCode>,
    <span key="1-1">
      Opens a page. Uses the newest browser when <InlineCode>--id</InlineCode> is not given.
    </span>,
  ],
  [<InlineCode key="2-0">{'oya ask "<prompt>" [--id <id>]'}</InlineCode>, 'Does a task described in words.'],
  [
    <span key="3-0">
      <InlineCode>oya ls</InlineCode>, <InlineCode>oya list</InlineCode>
    </span>,
    'Lists running browsers.',
  ],
  [<InlineCode key="4-0">{'oya status [--id <id>]'}</InlineCode>, 'Shows health, counters and recent activity.'],
  [<InlineCode key="5-0">{'oya open [--id <id>]'}</InlineCode>, 'Opens the live view in your browser.'],
  [
    <span key="6-0">
      <InlineCode>{'oya rm <id>...'}</InlineCode>, <InlineCode>{'oya stop <id>...'}</InlineCode>
    </span>,
    'Stops the listed browsers.',
  ],
  [<InlineCode key="7-0">oya rm --all</InlineCode>, 'Stops every browser of the project.'],
];

/** A sample in the "Oya CLI" section. */
const OYA_CLI_CODE_3 = `npx @oya-ai/cli ls`;

/** A sample in the "Oya CLI" section. */
const OYA_CLI_CODE_4 = `No browsers running.`;

/** The rows of a table in the "Oya CLI" section. */
const OYA_CLI_ROWS_4: ReactNode[][] = [
  [<InlineCode key="0-0">oya personas</InlineCode>, 'Lists profiles.'],
  [
    <InlineCode key="1-0">{'oya personas new [name] [--platform Win32|MacIntel|Linux] [--tz <zone>]'}</InlineCode>,
    'Creates a profile.',
  ],
  [
    <InlineCode key="2-0">{'oya personas edit <id> [--name <n>] [--max <n|none>] [--geo <cc>]'}</InlineCode>,
    'Changes the name, the concurrency cap or the location.',
  ],
  [
    <InlineCode key="3-0">{'oya personas clone <id> [--name <n>]'}</InlineCode>,
    'Creates a profile with the same kind of device.',
  ],
  [<InlineCode key="4-0">{'oya personas rm <id>...'}</InlineCode>, 'Deletes profiles.'],
  [
    <InlineCode key="5-0">{'oya cookies export <persona> [--out <file>] [--format json|playwright]'}</InlineCode>,
    'Writes the cookies of a profile.',
  ],
  [<InlineCode key="6-0">{'oya cookies import <persona> <file>'}</InlineCode>, 'Merges cookies from a JSON file.'],
  [
    <InlineCode key="7-0">{'oya cookies copy <from> <to>'}</InlineCode>,
    'Copies the logins of one profile into another.',
  ],
  [<InlineCode key="8-0">{'oya cookies clear <persona>'}</InlineCode>, 'Deletes the cookies of a profile.'],
];

/** The rows of a table in the "Oya CLI" section. */
const OYA_CLI_ROWS_5: ReactNode[][] = [
  [<InlineCode key="0-0">oya playbooks</InlineCode>, 'Lists saved playbooks.'],
  [<InlineCode key="1-0">{'oya playbooks export <name> [--out <file>]'}</InlineCode>, 'Writes one playbook as JSON.'],
  [
    <InlineCode key="2-0">{'oya playbooks import <file> [--name <name>] [--replace]'}</InlineCode>,
    'Saves an exported playbook in this project.',
  ],
];

/** A sample in the "Checking usage and limits" section. */
const CHECKING_USAGE_AND_LIMITS_CODE = `import { Oya } from "@oya-ai/browser";

const oya = new Oya();
console.log(await oya.usage());`;

/** A sample in the "Checking usage and limits" section. */
const CHECKING_USAGE_AND_LIMITS_CODE_2 = `npx @oya-ai/cli usage`;

/** A sample in the "Checking usage and limits" section. */
const CHECKING_USAGE_AND_LIMITS_CODE_3 = `curl https://oyabrowser.com/api/usage -H "Authorization: Bearer $OYA_API_KEY"`;

/** The rows of a table in the "Checking usage and limits" section. */
const CHECKING_USAGE_AND_LIMITS_ROWS: ReactNode[][] = [
  [
    <InlineCode key="0-0">current</InlineCode>,
    <span key="0-1">
      Counters for the current hour: <InlineCode>openBrowsers</InlineCode>, <InlineCode>commands</InlineCode>,{' '}
      <InlineCode>command_errors</InlineCode>, <InlineCode>chat_requests</InlineCode>,{' '}
      <InlineCode>chat_input_tokens</InlineCode>, <InlineCode>chat_output_tokens</InlineCode>,{' '}
      <InlineCode>browser_seconds</InlineCode>, <InlineCode>browsers_started</InlineCode>,{' '}
      <InlineCode>rate_limited</InlineCode>, <InlineCode>quota_denied</InlineCode>.
    </span>,
  ],
  [
    <InlineCode key="1-0">browsers</InlineCode>,
    <span key="1-1">
      <InlineCode>connected</InlineCode>, and the <InlineCode>quota</InlineCode> of concurrent browsers.
    </span>,
  ],
  [
    <InlineCode key="2-0">limits</InlineCode>,
    <span key="2-1">
      For each rate limit, such as <InlineCode>command</InlineCode>, <InlineCode>chat</InlineCode>,{' '}
      <InlineCode>provision</InlineCode> and <InlineCode>connect</InlineCode>: <InlineCode>limit</InlineCode> for each
      minute, <InlineCode>burst</InlineCode>, and <InlineCode>remaining</InlineCode>.
    </span>,
  ],
  [
    <InlineCode key="3-0">quotas</InlineCode>,
    <span key="3-1">
      <InlineCode>browsers</InlineCode>, <InlineCode>chatTokensPerHour</InlineCode>,{' '}
      <InlineCode>sandboxesPerHour</InlineCode>.
    </span>,
  ],
  [<InlineCode key="4-0">history</InlineCode>, 'The same counters for earlier hours.'],
];

/** The rows of a table in the "Receiving events with webhooks" section. */
const RECEIVING_EVENTS_WITH_WEBHOOKS_ROWS: ReactNode[][] = [
  [
    <span key="0-0">
      <InlineCode>session.queued</InlineCode>, <InlineCode>session.provisioning</InlineCode>,{' '}
      <InlineCode>session.ready</InlineCode>
    </span>,
    'A browser is waiting for capacity, starting, or ready.',
  ],
  [
    <span key="1-0">
      <InlineCode>session.disconnected</InlineCode>, <InlineCode>session.failed</InlineCode>,{' '}
      <InlineCode>session.unknown_outcome</InlineCode>
    </span>,
    'A browser dropped, failed, or ended in a state Oya could not confirm.',
  ],
  [
    <span key="2-0">
      <InlineCode>session.stopping</InlineCode>, <InlineCode>session.stopped</InlineCode>,{' '}
      <InlineCode>session.cleanup_pending</InlineCode>
    </span>,
    'A browser is stopping, has stopped, or has resources still to delete.',
  ],
  [
    <span key="3-0">
      <InlineCode>run.started</InlineCode>, <InlineCode>run.completed</InlineCode>, <InlineCode>run.failed</InlineCode>
    </span>,
    'A background run starts, finishes, or fails.',
  ],
  [
    <span key="4-0">
      <InlineCode>run.needs_attention</InlineCode>, <InlineCode>run.resumed</InlineCode>
    </span>,
    'A run is waiting for a person, or has carried on.',
  ],
  [
    <span key="5-0">
      <InlineCode>control.human</InlineCode>, <InlineCode>control.agent</InlineCode>,{' '}
      <InlineCode>control.paused</InlineCode>
    </span>,
    'Control of a browser passed to a person, back to the agent, or was paused.',
  ],
  [<InlineCode key="6-0">budget.threshold</InlineCode>, 'Spend crossed a budget threshold.'],
];

/** A sample in the "Receiving events with webhooks" section. */
const RECEIVING_EVENTS_WITH_WEBHOOKS_CODE = `const webhook = await oya.control.createWebhook("https://example.com/oya-events", [
  "run.failed",
  "run.needs_attention",
]);`;

/** A sample in the "Receiving events with webhooks" section. */
const RECEIVING_EVENTS_WITH_WEBHOOKS_CODE_2 = `npx @oya-ai/cli webhook new https://example.com/oya-events`;

/** The rows of a table in the "Receiving events with webhooks" section. */
const RECEIVING_EVENTS_WITH_WEBHOOKS_ROWS_2: ReactNode[][] = [
  [
    <InlineCode key="0-0">Oya-Event-Id</InlineCode>,
    'The ID of the event. Use it to ignore a delivery that you have already processed.',
  ],
  [
    <InlineCode key="1-0">Oya-Signature</InlineCode>,
    <span key="1-1">
      <InlineCode>{'t=<timestamp>,v1=<signature>'}</InlineCode>. The timestamp is Unix time in seconds. The signature is
      the hex HMAC-SHA256 of <InlineCode>{'<timestamp>.<body>'}</InlineCode> under the secret.
    </span>,
  ],
];

/** A sample in the "Receiving events with webhooks" section. */
const RECEIVING_EVENTS_WITH_WEBHOOKS_CODE_3 = `import { createHmac, timingSafeEqual } from "node:crypto";

export function verify(rawBody, header, secret) {
  const { t, v1 } = Object.fromEntries(header.split(",").map((part) => part.split("=")));
  const expected = createHmac("sha256", secret).update(\`\${t}.\${rawBody}\`).digest("hex");
  return v1.length === expected.length && timingSafeEqual(Buffer.from(v1), Buffer.from(expected));
}`;

/** A sample in the "Receiving events with webhooks" section. */
const RECEIVING_EVENTS_WITH_WEBHOOKS_CODE_4 = `const page = await oya.control.events(0);`;

/** The "Reference" section. */
function Reference() {
  return (
    <>
      <SectionHeading id="api-reference">Reference</SectionHeading>
      <p className="mb-3">
        This reference covers the REST API, the Oya SDKs for JavaScript and Python, the CLI, usage, and webhooks.
      </p>
    </>
  );
}

/** The "Reference" section, continued. */
function ReferencePart2() {
  return (
    <>
      <Label>Topics</Label>
      <Bullets>
        <li>
          <InlineLink href="#openapi-document-and-interactive-reference">
            OpenAPI document and interactive reference
          </InlineLink>
        </li>
        <li>
          <InlineLink href="#making-requests">Making requests</InlineLink>
        </li>
        <li>
          <InlineLink href="#errors">Errors</InlineLink>
        </li>
        <li>
          <InlineLink href="#sdk-operations">SDK operations</InlineLink>
        </li>
        <li>
          <InlineLink href="#choosing-where-a-browser-runs">Choosing where a browser runs</InlineLink>
        </li>
        <li>
          <InlineLink href="#attaching-to-a-running-browser">Attaching to a running browser</InlineLink>
        </li>
        <li>
          <InlineLink href="#oya-sdk-for-python">Oya SDK for Python</InlineLink>
        </li>
        <li>
          <InlineLink href="#oya-cli">Oya CLI</InlineLink>
        </li>
        <li>
          <InlineLink href="#checking-usage-and-limits">Checking usage and limits</InlineLink>
        </li>
        <li>
          <InlineLink href="#receiving-events-with-webhooks">Receiving events with webhooks</InlineLink>
        </li>
      </Bullets>
    </>
  );
}

/** The "OpenAPI document and interactive reference" section. */
function OpenapiDocumentAndInteractiveReference() {
  return (
    <>
      <TopicHeading id="openapi-document-and-interactive-reference">
        OpenAPI document and interactive reference
      </TopicHeading>
      <Table headers={['Resource', 'Address']} rows={OPENAPI_DOCUMENT_AND_INTERACTIVE_REFERENCE_ROWS} />
      <p className="mb-3">
        The interactive reference lists all 92 paths, shows each request and response, and generates a request in Shell,
        Ruby, Node.js, PHP and Python. You can import the OpenAPI document into Postman, Insomnia or Swagger UI, or use
        it to generate a client.
      </p>
      <Figure
        src="/docs/api-reference.png"
        alt={
          'The interactive API reference. A search box and the list of resource groups are on the left; the Oya Browser API introduction, the server address and the client library picker are on the right.'
        }
      />
    </>
  );
}

/** The "Making requests" section. */
function MakingRequests() {
  return (
    <>
      <TopicHeading id="making-requests">Making requests</TopicHeading>
      <Label>Endpoint</Label>
      <CodeBlock label="Example" plain>
        {MAKING_REQUESTS_CODE}
      </CodeBlock>
      <p className="mb-3">For a self-hosted deployment, use the address of your server.</p>
      <Label>Authentication</Label>
      <p className="mb-3">
        Send the project API key as a bearer token on every <InlineCode>/api</InlineCode> route.
      </p>
      <CodeBlock label="Terminal">{MAKING_REQUESTS_CODE_2}</CodeBlock>
      <WarnBox>
        <strong>Important</strong> Do not put the API key in a query string. Query strings are written to access logs.
      </WarnBox>
      <Label>Other protocols</Label>
      <Table headers={['Protocol', 'Address', 'Use']} rows={MAKING_REQUESTS_ROWS} />
    </>
  );
}

/** The "Errors" section. */
function Errors() {
  return (
    <>
      <TopicHeading id="errors">Errors</TopicHeading>
      <p className="mb-3">
        An error response has an HTTP status and a JSON body with an <InlineCode>error</InlineCode> message. Some errors
        also carry a machine-readable <InlineCode>code</InlineCode>.
      </p>
      <CodeBlock label="JSON">{ERRORS_CODE}</CodeBlock>
      <Table headers={['Status', 'Meaning']} rows={ERRORS_ROWS} />
    </>
  );
}

/** The "SDK operations" section. */
function SdkOperations() {
  return (
    <>
      <TopicHeading id="sdk-operations">SDK operations</TopicHeading>
      <p className="mb-3">
        Create a client with <InlineCode>new Oya()</InlineCode>. The client reads <InlineCode>OYA_API_KEY</InlineCode>{' '}
        from the environment.
      </p>
      <StepHeading id="oya-browser">oya.browser</StepHeading>
      <Table headers={['Operation', 'Description']} rows={SDK_OPERATIONS_ROWS} />
      <StepHeading id="browser">Browser</StepHeading>
      <Table headers={['Operation', 'Description']} rows={SDK_OPERATIONS_ROWS_2} />
      <StepHeading id="oya-profiles">oya.profiles</StepHeading>
      <p className="mb-3">
        Also available as <InlineCode>oya.personas</InlineCode>.
      </p>
      <Table headers={['Operation', 'Description']} rows={SDK_OPERATIONS_ROWS_3} />
      <p className="mb-3">
        The object that <InlineCode>use</InlineCode> returns has the same operations without the{' '}
        <InlineCode>id</InlineCode> argument, such as <InlineCode>profile.setCredentials(config)</InlineCode>.
      </p>
      <StepHeading id="oya-playbooks">oya.playbooks</StepHeading>
      <Table headers={['Operation', 'Description']} rows={SDK_OPERATIONS_ROWS_4} />
      <StepHeading id="oya-proxies">oya.proxies</StepHeading>
      <Table headers={['Operation', 'Description']} rows={SDK_OPERATIONS_ROWS_5} />
    </>
  );
}

/** The "Choosing where a browser runs" section. */
function ChoosingWhereABrowserRuns() {
  return (
    <>
      <TopicHeading id="choosing-where-a-browser-runs">Choosing where a browser runs</TopicHeading>
      <p className="mb-3">
        If you don&apos;t specify a provider, <InlineCode>start</InlineCode> uses the default provider of your project.
        The default is Oya Desktop when it is open and paired, and Oya Cloud otherwise. To change the default, choose{' '}
        <strong>Settings</strong>, and then choose <strong>Browsers</strong>.
      </p>
      <Table headers={['Provider', 'Description']} rows={CHOOSING_WHERE_A_BROWSER_RUNS_ROWS} />
      <p className="mb-3">
        For measured start times, script times and cost per run on each host, see{' '}
        <InlineLink href="https://browserwars.ai/#script">BrowserWars</InlineLink>.
      </p>
    </>
  );
}

/** The "Attaching to a running browser" section. */
function AttachingToARunningBrowser() {
  return (
    <>
      <TopicHeading id="attaching-to-a-running-browser">Attaching to a running browser</TopicHeading>
      <p className="mb-3">The following code example shows how to get a browser that is already running.</p>
      <CodeBlock label="JavaScript">{ATTACHING_TO_A_RUNNING_BROWSER_CODE}</CodeBlock>
      <p className="mb-3">
        The following code example shows how to attach Playwright to a running browser. Closing the client does not stop
        the browser.
      </p>
      <CodeBlock label="JavaScript">{ATTACHING_TO_A_RUNNING_BROWSER_CODE_2}</CodeBlock>
    </>
  );
}

/** The "Oya SDK for Python" section. */
function OyaSdkForPython() {
  return (
    <>
      <TopicHeading id="oya-sdk-for-python">Oya SDK for Python</TopicHeading>
      <p className="mb-3">
        The Oya SDK for Python has the same operations as the SDK for JavaScript, with Python names. This topic shows
        how to install the SDK and start a browser, and lists how the names differ.
      </p>
      <StepHeading id="step-1-install-the-sdk">Step 1: Install the SDK</StepHeading>
      <CodeBlock label="Terminal">{OYA_SDK_FOR_PYTHON_CODE}</CodeBlock>
      <Table headers={['Extra', 'Install with', 'Adds']} rows={OYA_SDK_FOR_PYTHON_ROWS} />
      <StepHeading id="step-2-start-a-browser">Step 2: Start a browser</StepHeading>
      <p className="mb-3">
        The following code example shows how to start a cloud browser, open a page, and list its tabs. Save the code as{' '}
        <InlineCode>first.py</InlineCode>.
      </p>
      <CodeBlock label="Python" language="python">
        {OYA_SDK_FOR_PYTHON_CODE_2}
      </CodeBlock>
      <p className="mb-3">Run the script.</p>
      <CodeBlock label="Terminal">{OYA_SDK_FOR_PYTHON_CODE_3}</CodeBlock>
      <p className="mb-3">The output is the following.</p>
      <CodeBlock label="Output" plain>
        {OYA_SDK_FOR_PYTHON_CODE_4}
      </CodeBlock>
      <StepHeading id="api-step-3-clean-up">Step 3: Clean up</StepHeading>
    </>
  );
}

/** The "Oya SDK for Python" section, continued. */
function OyaSdkForPythonPart2() {
  return (
    <>
      <p className="mb-3">
        The <InlineCode>with</InlineCode> block stops the browser when it ends, including when your code raises an
        error. If you do not use a <InlineCode>with</InlineCode> block, call <InlineCode>browser.stop()</InlineCode> in
        a <InlineCode>finally</InlineCode> block.
      </p>
      <NoteBox>
        <strong>Note</strong> A browser that has just stopped can stay in the output of <InlineCode>oya ls</InlineCode>{' '}
        for a few seconds.
      </NoteBox>
      <StepHeading id="using-the-asynchronous-client">Using the asynchronous client</StepHeading>
      <p className="mb-3">
        The following code example shows the same task with <InlineCode>AsyncOya</InlineCode>.
      </p>
      <CodeBlock label="Python" language="python">
        {OYA_SDK_FOR_PYTHON_CODE_5}
      </CodeBlock>
      <StepHeading id="differences-from-the-sdk-for-javascript">Differences from the SDK for JavaScript</StepHeading>
      <Table headers={['JavaScript', 'Python']} rows={OYA_SDK_FOR_PYTHON_ROWS_2} />
    </>
  );
}

/** The "Oya CLI" section. */
function OyaCli() {
  return (
    <>
      <TopicHeading id="oya-cli">Oya CLI</TopicHeading>
      <p className="mb-3">
        The Oya CLI starts, drives and stops browsers from a terminal. To list every command, run{' '}
        <InlineCode>oya --help</InlineCode>.
      </p>
      <StepHeading id="installing-the-cli">Installing the CLI</StepHeading>
      <p className="mb-3">The CLI requires Node.js 20 or later.</p>
      <Label>To run the CLI without installing it</Label>
      <CodeBlock label="Terminal">{OYA_CLI_CODE}</CodeBlock>
      <Label>To install the CLI</Label>
      <CodeBlock label="Terminal">{OYA_CLI_CODE_2}</CodeBlock>
      <StepHeading id="authenticating">Authenticating</StepHeading>
      <p className="mb-3">The CLI uses the first API key that it finds, in the following order:</p>
    </>
  );
}

/** The "Oya CLI" section, continued. */
function OyaCliPart2() {
  return (
    <>
      <Numbered>
        <li>
          The <InlineCode>--key</InlineCode> option.
        </li>
        <li>
          The <InlineCode>OYA_API_KEY</InlineCode> environment variable.
        </li>
        <li>
          The key that <InlineCode>oya login</InlineCode> saved on this machine.
        </li>
      </Numbered>
      <p className="mb-3">
        The server address is resolved in the same way: the <InlineCode>--url</InlineCode> option, then{' '}
        <InlineCode>OYA_BASE_URL</InlineCode>, then the address that <InlineCode>oya login</InlineCode> saved.
      </p>
      <Table headers={['Command', 'Description']} rows={OYA_CLI_ROWS} />
      <StepHeading id="global-options">Global options</StepHeading>
      <Table headers={['Option', 'Description']} rows={OYA_CLI_ROWS_2} />
      <StepHeading id="browser-commands">Browser commands</StepHeading>
      <Table headers={['Command', 'Description']} rows={OYA_CLI_ROWS_3} />
      <Label>Example</Label>
      <CodeBlock label="Terminal">{OYA_CLI_CODE_3}</CodeBlock>
    </>
  );
}

/** The "Oya CLI" section, continued. */
function OyaCliPart3() {
  return (
    <>
      <p className="mb-3">The output is similar to the following.</p>
      <CodeBlock label="Output" plain>
        {OYA_CLI_CODE_4}
      </CodeBlock>
      <StepHeading id="profile-and-cookie-commands">Profile and cookie commands</StepHeading>
      <p className="mb-3">The CLI uses the older name, persona, for a profile.</p>
      <Table headers={['Command', 'Description']} rows={OYA_CLI_ROWS_4} />
      <StepHeading id="playbook-commands">Playbook commands</StepHeading>
      <Table headers={['Command', 'Description']} rows={OYA_CLI_ROWS_5} />
    </>
  );
}

/** The "Checking usage and limits" section. */
function CheckingUsageAndLimits() {
  return (
    <>
      <TopicHeading id="checking-usage-and-limits">Checking usage and limits</TopicHeading>
      <p className="mb-3">The following code example shows how to read your usage and remaining allowance.</p>
      <CodeBlock label="JavaScript">{CHECKING_USAGE_AND_LIMITS_CODE}</CodeBlock>
      <Label>To check usage (CLI)</Label>
      <CodeBlock label="Terminal">{CHECKING_USAGE_AND_LIMITS_CODE_2}</CodeBlock>
      <Label>To check usage (HTTP)</Label>
      <CodeBlock label="Terminal">{CHECKING_USAGE_AND_LIMITS_CODE_3}</CodeBlock>
      <p className="mb-3">The response has the following structure.</p>
      <Table headers={['Field', 'Description']} rows={CHECKING_USAGE_AND_LIMITS_ROWS} />
      <p className="mb-3">
        To cap what one browser can spend, pass <InlineCode>budgetUsd</InlineCode> to{' '}
        <InlineCode>oya.browser.start</InlineCode>. When spend crosses a threshold, Oya emits a{' '}
        <InlineCode>budget.threshold</InlineCode> event.
      </p>
    </>
  );
}

/** The "Receiving events with webhooks" section. */
function ReceivingEventsWithWebhooks() {
  return (
    <>
      <TopicHeading id="receiving-events-with-webhooks">Receiving events with webhooks</TopicHeading>
      <p className="mb-3">
        Oya records a durable event each time a session or a run changes state. You can receive events at your own
        endpoint, or read them with a cursor.
      </p>
      <Table headers={['Event', 'Emitted when']} rows={RECEIVING_EVENTS_WITH_WEBHOOKS_ROWS} />
      <p className="mb-3">
        The following code example shows how to register a webhook for failed runs and runs that need a person.
      </p>
      <CodeBlock label="JavaScript">{RECEIVING_EVENTS_WITH_WEBHOOKS_CODE}</CodeBlock>
      <Label>To register a webhook (CLI)</Label>
      <CodeBlock label="Terminal">{RECEIVING_EVENTS_WITH_WEBHOOKS_CODE_2}</CodeBlock>
      <Label>To register a webhook (console)</Label>
      <Numbered>
        <li>
          In the navigation pane, choose <strong>Settings</strong>.
        </li>
        <li>
          Choose <strong>Webhooks</strong>.
        </li>
      </Numbered>
    </>
  );
}

/** The "Receiving events with webhooks" section, continued. */
function ReceivingEventsWithWebhooksPart2() {
  return (
    <>
      <WarnBox>
        <strong>Important</strong> Deliveries are signed and are sent at least once. Verify the signature, and make your
        handler safe to run twice for the same event. To send a delivery again, call{' '}
        <InlineCode>oya.control.replayDelivery(id)</InlineCode>.
      </WarnBox>
      <Label>Verifying a delivery</Label>
      <p className="mb-3">
        When you create a webhook, the response contains a <InlineCode>secret</InlineCode>. Oya shows the secret once.
        Each delivery carries the following headers.
      </p>
      <Table headers={['Header', 'Value']} rows={RECEIVING_EVENTS_WITH_WEBHOOKS_ROWS_2} />
      <p className="mb-3">
        The following code example shows how to verify a delivery. Pass the body exactly as it was received, before it
        is parsed.
      </p>
      <CodeBlock label="JavaScript">{RECEIVING_EVENTS_WITH_WEBHOOKS_CODE_3}</CodeBlock>
      <NoteBox>
        <strong>Note</strong> A webhook URL must use HTTPS. Only an administrator can create or remove a webhook.
      </NoteBox>
      <p className="mb-3">
        The following code example shows how to read events without a webhook. Pass the cursor of the last event you
        processed.
      </p>
      <CodeBlock label="JavaScript">{RECEIVING_EVENTS_WITH_WEBHOOKS_CODE_4}</CodeBlock>
    </>
  );
}

/** The Reference part of the docs. */
export function ApiDocs() {
  return (
    <>
      <Reference />
      <ReferencePart2 />
      <OpenapiDocumentAndInteractiveReference />
      <MakingRequests />
      <Errors />
      <SdkOperations />
      <ChoosingWhereABrowserRuns />
      <AttachingToARunningBrowser />
      <OyaSdkForPython />
      <OyaSdkForPythonPart2 />
      <OyaCli />
      <OyaCliPart2 />
      <OyaCliPart3 />
      <CheckingUsageAndLimits />
      <ReceivingEventsWithWebhooks />
      <ReceivingEventsWithWebhooksPart2 />
    </>
  );
}
