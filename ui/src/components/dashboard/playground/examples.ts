/** The starting documents are shared by the editor, Play and the standalone exporter. */
import { useState } from 'react';
import { STARTER } from './constants';

/** The examples as the list shows them: what they teach, in the order to learn it. */
export const EXAMPLE_GROUPS = {
  Basics: ['Getting started', 'CDP', 'Playbook', 'Full example'],
  'Plain language': ['Ask a question', 'Compare two sites', 'Fill in a form'],
  'Sign in': ['Password sign-in', 'Saved login with Notes', 'Two-factor sign-in', 'Solve a CAPTCHA'],
  Playbooks: ['Save and replay'],
  'Your project': ['Project status', 'Event log', 'Device profiles', 'Browser vendors'],
} as const;
/** Every example, in the same order. */
export const EXAMPLES = Object.values(EXAMPLE_GROUPS).flat();
/** Stable key for a draft and its corresponding execution. */
export type Example = (typeof EXAMPLES)[number];
/** Explain the live side effects before Play and in the standalone file. */
export const NOTES_NOTICE =
  'This example creates a temporary account on the live Expand Testing Notes site, signs in twice, then deletes the note and account. No personal login needed.';
/** Initial programs contain only operations the editor and full-file export both support. */
export const EXAMPLE_SOURCES: Record<Example, string> = {
  'Getting started': STARTER,
  CDP: `// Inspect the protocol spoken by this browser.
const version = await cdp.version();
console.log(version.product, version.protocolVersion);`,
  Playbook: `// Replay a one-step navigation workflow. No saved playbook is required.
const url = "https://oyabrowser.com/docs";
const result = await playbook.navigate(url);
console.log(result);

const pages = await browser.tabs();
console.log(pages);`,
  'Full example': `const url = "https://oyabrowser.com/docs";
const id = await browser.openTab(url);
const page = await waitForTab(id);
console.log("Page", page);

const version = await cdp.version();
console.log("CDP", version);

const pages = await browser.tabs();
console.log("Open tabs", pages);`,
  'Ask a question': `// Open a page and ask about it in plain English.
await browser.goto("https://news.ycombinator.com");
const answer = await browser.ask("What are the top 3 stories and their points?");
console.log(answer);`,
  'Compare two sites': `// The same browser, two sites, one question each.
await browser.goto("https://github.com/trending");
const trending = await browser.ask("Name the top 3 repositories, one per line.");
console.log("GitHub trending", trending);

await browser.goto("https://news.ycombinator.com");
const stories = await browser.ask("Name the top 3 stories, one per line.");
console.log("Hacker News", stories);`,
  'Fill in a form': `// The agent types each {{name}} from data. This is a public test form.
await browser.goto("https://httpbin.org/forms/post");
const result = await browser.ask(
  "Order a large pizza with bacon for {{name}}, phone {{phone}}, then submit the order.",
  { data: { name: "Ada Lovelace", phone: "555-0100" } }
);
console.log(result);`,
  'Password sign-in': `// The agent types secrets without ever seeing them. This is a public test account.
await browser.goto("https://authenticationtest.com/simpleFormAuth/");
const result = await browser.ask(
  "Sign in as {{user}} with {{password}}, then say what the page shows.",
  { secrets: { user: "simpleForm@authenticationtest.com", password: "pa$$w0rd" } }
);
console.log(result);`,
  'Saved login with Notes': `// ${NOTES_NOTICE}
// 1. Register with a generated login.
// 2. Save it on a fresh profile, sign in and create a note.
// 3. Sign out. Use another empty profile to recover the note.
// 4. Edit, complete, search and remove it. Verify account removal.
// See the SDK calls below in savedLogin and signIn.
await notes.savedLogin();`,
  'Two-factor sign-in': `// {{seed|totp}} types the current one-time code. This is a public test account.
await browser.goto("https://authenticationtest.com/totpChallenge/");
const result = await browser.ask(
  "Sign in as {{user}} with {{password}} and the one-time code {{seed|totp}}. Then say what the page shows.",
  { secrets: { user: "totp@authenticationtest.com", password: "pa$$w0rd", seed: "I65VU7K5ZQL7WB4E" } }
);
console.log(result);`,
  'Solve a CAPTCHA': `// Finds the CAPTCHA on Google's public demo.
// Solving it needs a CAPTCHA solver in Settings.
await browser.goto("https://www.google.com/recaptcha/api2/demo");
const result = await browser.solveCaptcha();
console.log(result);`,
  'Save and replay': `// 1. Do the task once with the agent.
await browser.goto("https://httpbin.org/forms/post");
const order = await browser.ask(
  "Order a large pizza with bacon for {{name}}, phone {{phone}}, then submit the order.",
  { data: { name: "Ada Lovelace", phone: "555-0100" } }
);
console.log(order);

// 2. Save it. It stays in your project, under Recorded workflows.
const saved = await browser.toPlaybook("playground-pizza-order");
console.log("Saved", saved.name);
console.log(saved.code);

// 3. Replay it with new values, without the agent.
const replay = await browser.play("playground-pizza-order", { name: "Alan Turing", phone: "555-0199" });
console.log("Replayed", replay);`,
  'Project status': `// What is running now, including the browser this example started.
const status = await project.status();
console.log(status);`,
  'Event log': `// The newest events in your project: browsers starting, stopping or needing a person.
const events = await project.events();
console.log(events);`,
  'Device profiles': `// A profile is one device: sites see the same one on every run.
const profiles = await project.profiles();
console.log(profiles);`,
  'Browser vendors': `// The same code runs on each vendor whose key is in Settings.
const vendors = await project.vendors();
console.log(vendors);`,
};

/** Keep each project's edited examples across ordinary dashboard navigation. */
export function useExamples() {
  const [selected, select] = useState<Example>('Getting started');
  const [drafts, setDrafts] = useState(EXAMPLE_SOURCES);
  const edit = (source: string) => setDrafts((previous) => ({ ...previous, [selected]: source }));
  return { selected, select, source: drafts[selected], edit };
}
