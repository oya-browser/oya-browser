/**
 * Docs: playbooks. Covers replaying a saved task with no model, variables and secrets, repair when a page changes, export and background runs.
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
  Jump,
  Table,
} from '../_docs/blocks';

/** A sample in the "Step 1: Replay a playbook" section. */
const STEP_1_REPLAY_A_PLAYBOOK_CODE = `import { Oya } from "@oya-ai/browser";

const oya = new Oya();
const browser = await oya.browser.start();
try {
  console.log(await browser.play("pizza-order", { name: "Katherine Johnson", size: "Medium" }));
} finally {
  await browser.stop();
}`;

/** A sample in the "Step 1: Replay a playbook" section. */
const STEP_1_REPLAY_A_PLAYBOOK_CODE_2 = `{ steps: 4, total: 4, fellBack: false }`;

/** The rows of a table in the "Step 1: Replay a playbook" section. */
const STEP_1_REPLAY_A_PLAYBOOK_ROWS: ReactNode[][] = [
  [<InlineCode key="0-0">steps</InlineCode>, 'The number of recorded steps that ran.'],
  [<InlineCode key="1-0">total</InlineCode>, 'The number of steps in the playbook.'],
  [
    <InlineCode key="2-0">fellBack</InlineCode>,
    <span key="2-1">
      <InlineCode>false</InlineCode> when no step needed repair.
    </span>,
  ],
];

/** A sample in the "Step 3: Clean up" section. */
const STEP_3_CLEAN_UP_CODE = `await oya.playbooks.remove("pizza-order");`;

/** A sample in the "Using variables and secrets" section. */
const USING_VARIABLES_AND_SECRETS_CODE = `await browser.ask("Sign in as {{user}} with {{password}}, then open claims", {
  data: { user: "ops@clinic.example" },
  secrets: { password: process.env.PORTAL_PASSWORD },
});`;

/** The rows of a table in the "Using variables and secrets" section. */
const USING_VARIABLES_AND_SECRETS_ROWS: ReactNode[][] = [
  [<InlineCode key="0-0">data</InlineCode>, 'Yes', 'Yes'],
  [<InlineCode key="1-0">secrets</InlineCode>, 'No', 'No'],
];

/** A sample in the "How Oya repairs a playbook" section. */
const HOW_OYA_REPAIRS_A_PLAYBOOK_CODE = `await browser.play("pizza-order", { name: "Ada Lovelace" }, { autoHeal: false });`;

/** A sample in the "Running the generated code" section. */
const RUNNING_THE_GENERATED_CODE_CODE = `import run from "./pizza-order.js";

await run(page, { name: "Grace Hopper", size: "Large" });`;

/** A sample in the "Moving a playbook between projects" section. */
const MOVING_A_PLAYBOOK_BETWEEN_PROJECTS_CODE = `const doc = await staging.playbooks.export("pizza-order");
await production.playbooks.import(doc, { overwrite: true });`;

/** A sample in the "Moving a playbook between projects" section. */
const MOVING_A_PLAYBOOK_BETWEEN_PROJECTS_CODE_2 = `oya playbooks export pizza-order --out pizza-order.json
oya playbooks import pizza-order.json --replace`;

/** A sample in the "Running a playbook in the background" section. */
const RUNNING_A_PLAYBOOK_IN_THE_BACKGROUND_CODE = `await browser.submit({ playbook: "pizza-order" }, {
  data: { name: "Ada Lovelace" },
  onSuccess: (result) => save(result),
  onHealed: () => notify("the page changed; the playbook was fixed"),
  onHumanAttention: async (request) => { await request.respond("done"); },
});`;

/** A sample in the "API reference" section. */
const API_REFERENCE_CODE = `const result = await browser.play("string", { name: value }, { autoHeal: true | false });`;

/** The rows of a table in the "API reference" section. */
const API_REFERENCE_ROWS: ReactNode[][] = [
  [
    <InlineCode key="0-0">name</InlineCode>,
    'string',
    'Yes',
    <span key="0-3">
      The playbook to replay. Use <InlineCode>{'"<name>:draft"'}</InlineCode> to try a draft.
    </span>,
  ],
  [
    <InlineCode key="1-0">data</InlineCode>,
    'object',
    'No',
    'Values for the variables. A variable that you leave out uses its recorded value.',
  ],
  [
    <InlineCode key="2-0">options.autoHeal</InlineCode>,
    'boolean',
    'No',
    <span key="2-3">
      When <InlineCode>false</InlineCode>, a step that fails throws its error and the agent does not repair it. Default:{' '}
      <InlineCode>true</InlineCode>.
    </span>,
  ],
];

/** The rows of a table in the "API reference" section. */
const API_REFERENCE_ROWS_2: ReactNode[][] = [
  [<InlineCode key="0-0">steps</InlineCode>, 'number', 'The recorded steps that ran.'],
  [<InlineCode key="1-0">total</InlineCode>, 'number', 'The steps in the playbook.'],
  [
    <InlineCode key="2-0">fellBack</InlineCode>,
    'boolean',
    <span key="2-2">
      <InlineCode>true</InlineCode> when the agent had to take over.
    </span>,
  ],
  [
    <InlineCode key="3-0">healed</InlineCode>,
    'boolean',
    <span key="3-2">
      <InlineCode>true</InlineCode> when a repair replaced broken steps.
    </span>,
  ],
];

/** The "Working with playbooks" section. */
function WorkingWithPlaybooks() {
  return (
    <>
      <SectionHeading id="playbooks">Working with playbooks</SectionHeading>
      <p className="mb-3">
        A playbook is a task that was done once and saved as Playwright steps. Replaying a playbook runs those steps
        with no model, so a replay is fast, uses no tokens, and does the same thing every time. This topic shows how to
        replay a playbook with new inputs, and describes variables, secrets, repair, and moving a playbook between
        projects.
      </p>
    </>
  );
}

/** The "Working with playbooks" section, continued. */
function WorkingWithPlaybooksPart2() {
  return (
    <>
      <Label>Topics</Label>
      <Bullets>
        <li>
          <InlineLink href="#playbooks-prerequisites">Prerequisites</InlineLink>
        </li>
        <li>
          <InlineLink href="#step-1-replay-a-playbook">Step 1: Replay a playbook</InlineLink>
        </li>
        <li>
          <InlineLink href="#step-2-view-the-playbook-in-the-console">
            Step 2: View the playbook in the console
          </InlineLink>
        </li>
        <li>
          <InlineLink href="#playbooks-step-3-clean-up">Step 3: Clean up</InlineLink>
        </li>
        <li>
          <InlineLink href="#using-variables-and-secrets">Using variables and secrets</InlineLink>
        </li>
        <li>
          <InlineLink href="#healing">How Oya repairs a playbook</InlineLink>
        </li>
        <li>
          <InlineLink href="#running-the-generated-code">Running the generated code</InlineLink>
        </li>
        <li>
          <InlineLink href="#moving-a-playbook-between-projects">Moving a playbook between projects</InlineLink>
        </li>
        <li>
          <InlineLink href="#running-a-playbook-in-the-background">Running a playbook in the background</InlineLink>
        </li>
        <li>
          <InlineLink href="#playbooks-api-reference">API reference</InlineLink>
        </li>
        <li>
          <InlineLink href="#playbooks-next-steps">Next steps</InlineLink>
        </li>
      </Bullets>
    </>
  );
}

/** The "Prerequisites" section. */
function Prerequisites() {
  return (
    <>
      <TopicHeading id="playbooks-prerequisites">Prerequisites</TopicHeading>
      <p className="mb-3">Before you begin, you must have the following:</p>
      <Bullets>
        <li>
          The project API key in the <InlineCode>OYA_API_KEY</InlineCode> environment variable, and the SDK installed
          with <InlineCode>npm install @oya-ai/browser</InlineCode>.
        </li>
        <li>
          A saved playbook. The examples use <InlineCode>pizza-order</InlineCode>, which you create in Quickstart:
          Record a workflow with the SDK.
        </li>
      </Bullets>
    </>
  );
}

/** The "Step 1: Replay a playbook" section. */
function Step1ReplayAPlaybook() {
  return (
    <>
      <TopicHeading id="step-1-replay-a-playbook">Step 1: Replay a playbook</TopicHeading>
      <p className="mb-3">The following code example shows how to replay a saved playbook with new inputs.</p>
      <CodeBlock label="JavaScript">{STEP_1_REPLAY_A_PLAYBOOK_CODE}</CodeBlock>
      <Label>To run the example</Label>
      <Numbered>
        <li>
          Save the code as <InlineCode>playbooks.mjs</InlineCode>.
        </li>
        <li>
          Run <InlineCode>node playbooks.mjs</InlineCode>.
        </li>
      </Numbered>
      <p className="mb-3">The output is similar to the following.</p>
      <CodeBlock label="Output" plain>
        {STEP_1_REPLAY_A_PLAYBOOK_CODE_2}
      </CodeBlock>
      <Table headers={['Field', 'Description']} rows={STEP_1_REPLAY_A_PLAYBOOK_ROWS} />
      <p className="mb-3">
        For replay pass rates measured against other hosts, see{' '}
        <InlineLink href="https://browserwars.ai/#native">BrowserWars</InlineLink>.
      </p>
    </>
  );
}

/** The "Step 2: View the playbook in the console" section. */
function Step2ViewThePlaybookInTheConsole() {
  return (
    <>
      <TopicHeading id="step-2-view-the-playbook-in-the-console">Step 2: View the playbook in the console</TopicHeading>
      <Label>To view a playbook (console)</Label>
      <Numbered>
        <li>
          Open the Oya console at{' '}
          <InlineLink href="https://oyabrowser.com/dashboard">https://oyabrowser.com/dashboard</InlineLink>.
        </li>
        <li>
          In the navigation pane, choose <strong>Recorded workflows (Playbooks)</strong>.
        </li>
        <li>Choose the playbook to see its variables and steps.</li>
      </Numbered>
      <Figure
        src="/docs/console-playbooks.png"
        alt={
          'The Recorded workflows (Playbooks) page of the Oya console, listing the pizza-order playbook with its two variables, name and size, and four steps.'
        }
      />
    </>
  );
}

/** The "Step 3: Clean up" section. */
function Step3CleanUp() {
  return (
    <>
      <TopicHeading id="playbooks-step-3-clean-up">Step 3: Clean up</TopicHeading>
      <p className="mb-3">If you no longer need the playbook, delete it.</p>
      <Label>To delete a playbook (console)</Label>
      <Numbered>
        <li>
          In the navigation pane, choose <strong>Recorded workflows (Playbooks)</strong>.
        </li>
        <li>Choose the playbook, and then delete it.</li>
      </Numbered>
      <Label>To delete a playbook (SDK)</Label>
      <CodeBlock label="JavaScript">{STEP_3_CLEAN_UP_CODE}</CodeBlock>
    </>
  );
}

/** The "Using variables and secrets" section. */
function UsingVariablesAndSecrets() {
  return (
    <>
      <TopicHeading id="using-variables-and-secrets">Using variables and secrets</TopicHeading>
      <p className="mb-3">
        To make a value an input, write it in the prompt as <InlineCode>{'{{name}}'}</InlineCode> and pass it in{' '}
        <InlineCode>data</InlineCode> or <InlineCode>secrets</InlineCode>. The agent types the value through the
        placeholder, so the playbook keeps the name and not the value.
      </p>
      <p className="mb-3">The following code example shows how to record a task that takes one input and one secret.</p>
      <CodeBlock label="JavaScript">{USING_VARIABLES_AND_SECRETS_CODE}</CodeBlock>
      <Table
        headers={['Passed in', 'The model sees it', 'Saved as a default']}
        rows={USING_VARIABLES_AND_SECRETS_ROWS}
      />
      <p className="mb-3">
        <InlineCode>play(name)</InlineCode> with no values repeats the recording. Pass only the values that change.
        Values that the agent chose by itself, such as the pizza size, also become variables.
      </p>
      <NoteBox>
        <strong>Note</strong> A free-text field, such as a comment box, should not hold the same text on every run. Oya
        leaves such a field to your model, with one short call for each field, and lists these fields in{' '}
        <InlineCode>playbook.answers</InlineCode>. To type fixed text instead, pass the field&apos;s key to{' '}
        <InlineCode>play</InlineCode>. A playbook with no such field makes no model call.
      </NoteBox>
    </>
  );
}

/** The "How Oya repairs a playbook" section. */
function HowOyaRepairsAPlaybook() {
  return (
    <>
      <TopicHeading id="healing">How Oya repairs a playbook</TopicHeading>
      <p className="mb-3">
        If a step no longer fits the page, the agent finishes the task from that step, and its fix replaces the broken
        steps. The next replay then runs without a model. The result contains <InlineCode>healed: true</InlineCode>.
      </p>
      <p className="mb-3">
        The following code example shows how to turn repair off, so that the replay throws the error of the step
        instead.
      </p>
      <CodeBlock label="JavaScript">{HOW_OYA_REPAIRS_A_PLAYBOOK_CODE}</CodeBlock>
      <NoteBox>
        <strong>Note</strong> In Oya Desktop, a repair is saved as a separate paused draft for you to review. The
        original stays unchanged. Checks that you recorded are never repaired automatically.
      </NoteBox>
      <p className="mb-3">
        A replay that reaches a sign-in page signs in with the login and second factor stored on the profile of the
        browser, and then carries on. For more information, see <Jump to="personas">Working with profiles</Jump>.
      </p>
    </>
  );
}

/** The "Running the generated code" section. */
function RunningTheGeneratedCode() {
  return (
    <>
      <TopicHeading id="running-the-generated-code">Running the generated code</TopicHeading>
      <p className="mb-3">
        <InlineCode>playbook.code</InlineCode> is the same flow as a Playwright module that you own. You can keep it in
        source control and run it on any Playwright page.
      </p>
      <p className="mb-3">The following code example shows how to run the generated module.</p>
      <CodeBlock label="JavaScript">{RUNNING_THE_GENERATED_CODE_CODE}</CodeBlock>
    </>
  );
}

/** The "Moving a playbook between projects" section. */
function MovingAPlaybookBetweenProjects() {
  return (
    <>
      <TopicHeading id="moving-a-playbook-between-projects">Moving a playbook between projects</TopicHeading>
      <p className="mb-3">The following code example shows how to copy a playbook from one project to another.</p>
      <CodeBlock label="JavaScript">{MOVING_A_PLAYBOOK_BETWEEN_PROJECTS_CODE}</CodeBlock>
      <Label>To move a playbook (CLI)</Label>
      <CodeBlock label="Terminal">{MOVING_A_PLAYBOOK_BETWEEN_PROJECTS_CODE_2}</CodeBlock>
      <WarnBox>
        <strong>Important</strong> Secrets travel by name only. Set their values in the project that receives the
        playbook.
      </WarnBox>
    </>
  );
}

/** The "Running a playbook in the background" section. */
function RunningAPlaybookInTheBackground() {
  return (
    <>
      <TopicHeading id="running-a-playbook-in-the-background">Running a playbook in the background</TopicHeading>
      <p className="mb-3">
        The following code example shows how to submit a replay and receive the result through callbacks.{' '}
        <InlineCode>onHumanAttention</InlineCode> is called for a CAPTCHA or a code that nothing could solve, and the
        run waits until you respond.
      </p>
      <CodeBlock label="JavaScript">{RUNNING_A_PLAYBOOK_IN_THE_BACKGROUND_CODE}</CodeBlock>
      <p className="mb-3">
        To be told about failed runs without a callback, see <Jump to="api-reference">Reference</Jump>.
      </p>
    </>
  );
}

/** The "API reference" section. */
function ApiReference() {
  return (
    <>
      <TopicHeading id="playbooks-api-reference">API reference</TopicHeading>
      <StepHeading id="play">play</StepHeading>
      <p className="mb-3">Replays a playbook with no model.</p>
      <Label>Request syntax</Label>
      <CodeBlock label="JavaScript">{API_REFERENCE_CODE}</CodeBlock>
      <Label>Parameters</Label>
      <Table headers={['Name', 'Type', 'Required', 'Description']} rows={API_REFERENCE_ROWS} />
      <Label>Returns</Label>
      <Table headers={['Property', 'Type', 'Description']} rows={API_REFERENCE_ROWS_2} />
    </>
  );
}

/** The "Next steps" section. */
function NextSteps() {
  return (
    <>
      <TopicHeading id="playbooks-next-steps">Next steps</TopicHeading>
      <Bullets>
        <li>
          To run a playbook on a schedule, choose <strong>Scheduled tasks</strong> in the console.
        </li>
        <li>
          To store what a replay signs in with, see <Jump to="personas">Working with profiles</Jump>.
        </li>
        <li>
          To call the playbook routes without the SDK, see <Jump to="api-reference">Reference</Jump>.
        </li>
      </Bullets>
    </>
  );
}

/** The Playbooks part of the docs. */
export function PlaybooksDocs() {
  return (
    <>
      <WorkingWithPlaybooks />
      <WorkingWithPlaybooksPart2 />
      <Prerequisites />
      <Step1ReplayAPlaybook />
      <Step2ViewThePlaybookInTheConsole />
      <Step3CleanUp />
      <UsingVariablesAndSecrets />
      <HowOyaRepairsAPlaybook />
      <RunningTheGeneratedCode />
      <MovingAPlaybookBetweenProjects />
      <RunningAPlaybookInTheBackground />
      <ApiReference />
      <NextSteps />
    </>
  );
}
