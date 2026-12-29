/**
 * Docs: self-hosting. Covers installing the stack, pointing code at it, its limits and updates.
 */
'use client';

import type { ReactNode } from 'react';
import {
  CodeBlock,
  InlineCode,
  InlineLink,
  NoteBox,
  SectionHeading,
  TopicHeading,
  Label,
  Bullets,
  Numbered,
  Jump,
  Table,
} from '../_docs/blocks';

/** A sample in the "Step 1: Run the installer" section. */
const STEP_1_RUN_THE_INSTALLER_CODE = `curl -fsSL https://raw.githubusercontent.com/oya-browser/oya-browser/main/install.sh | sh`;

/** A sample in the "Step 1: Run the installer" section. */
const STEP_1_RUN_THE_INSTALLER_CODE_2 = `curl -fsSL https://raw.githubusercontent.com/oya-browser/oya-browser/main/install.sh | sh -s -- --yes`;

/** A sample in the "Step 2: Point your code at the deployment" section. */
const STEP_2_POINT_YOUR_CODE_AT_THE_DEPLOYMENT_CODE = `export OYA_BASE_URL="http://localhost:3100"
export OYA_API_KEY="<the key that the installer printed>"`;

/** A sample in the "Step 3: Verify the installation" section. */
const STEP_3_VERIFY_THE_INSTALLATION_CODE = `npx @oya-ai/cli ls`;

/** The rows of a table in the "Deploying to production" section. */
const DEPLOYING_TO_PRODUCTION_ROWS: ReactNode[][] = [
  [
    <InlineCode key="0-0">docker</InlineCode>,
    'One Docker host',
    'Containers on a private network',
    'Postgres container',
    "Caddy, with a Let's Encrypt certificate",
  ],
  [
    <InlineCode key="1-0">ecs</InlineCode>,
    'Amazon ECS on Fargate',
    'Fargate tasks in the same cluster',
    'Amazon RDS for PostgreSQL, Multi-AZ',
    'Application Load Balancer, with your ACM certificate',
  ],
  [
    <InlineCode key="2-0">k8s</InlineCode>,
    'Any Kubernetes cluster',
    'Pods in the same namespace',
    'Your managed Postgres, or one in the cluster',
    'Your Ingress controller',
  ],
  [
    <InlineCode key="3-0">gcloud</InlineCode>,
    'GKE Autopilot',
    'Pods in the same namespace',
    'Cloud SQL, private IP',
    'Google-managed certificate',
  ],
];

/** A sample in the "Deploying to production" section. */
const DEPLOYING_TO_PRODUCTION_CODE = `cd deployments/docker
./deploy.sh deploy --domain oya.example.com
./deploy.sh smoke`;

/** A sample in the "Updating a deployment" section. */
const UPDATING_A_DEPLOYMENT_CODE = `curl -fsSL https://raw.githubusercontent.com/oya-browser/oya-browser/main/update.sh | sh`;

/** The "Self-hosting Oya Browser" section. */
function SelfHostingOyaBrowser() {
  return (
    <>
      <SectionHeading id="self-hosting">Self-hosting Oya Browser</SectionHeading>
      <p className="mb-3">
        You can run the Oya server and its browsers on your own machines. One command installs Oya with Docker and
        prints an API key. The rest of this documentation then works unchanged against your deployment. This topic shows
        how to install, check, configure and update a self-hosted deployment.
      </p>
    </>
  );
}

/** The "Self-hosting Oya Browser" section, continued. */
function SelfHostingOyaBrowserPart2() {
  return (
    <>
      <Label>Topics</Label>
      <Bullets>
        <li>
          <InlineLink href="#self-hosting-prerequisites">Prerequisites</InlineLink>
        </li>
        <li>
          <InlineLink href="#step-1-run-the-installer">Step 1: Run the installer</InlineLink>
        </li>
        <li>
          <InlineLink href="#step-2-point-your-code-at-the-deployment">
            Step 2: Point your code at the deployment
          </InlineLink>
        </li>
        <li>
          <InlineLink href="#step-3-verify-the-installation">Step 3: Verify the installation</InlineLink>
        </li>
        <li>
          <InlineLink href="#deploying-to-production">Deploying to production</InlineLink>
        </li>
        <li>
          <InlineLink href="#limits-and-licence">Limits and licence</InlineLink>
        </li>
        <li>
          <InlineLink href="#updating-a-deployment">Updating a deployment</InlineLink>
        </li>
        <li>
          <InlineLink href="#self-hosting-next-steps">Next steps</InlineLink>
        </li>
      </Bullets>
    </>
  );
}

/** The "Prerequisites" section. */
function Prerequisites() {
  return (
    <>
      <TopicHeading id="self-hosting-prerequisites">Prerequisites</TopicHeading>
      <p className="mb-3">The host must have the following installed:</p>
      <Bullets>
        <li>Git</li>
        <li>Docker</li>
        <li>Node.js 20 or later</li>
      </Bullets>
    </>
  );
}

/** The "Step 1: Run the installer" section. */
function Step1RunTheInstaller() {
  return (
    <>
      <TopicHeading id="step-1-run-the-installer">Step 1: Run the installer</TopicHeading>
      <Label>To install with the wizard</Label>
      <Numbered>
        <li>
          Run the following command.<CodeBlock label="Terminal">{STEP_1_RUN_THE_INSTALLER_CODE}</CodeBlock>
        </li>
        <li>
          Answer the six questions. The installer writes the configuration, starts the stack, and waits until the server
          is ready.
        </li>
        <li>Note the base URL and the API key that the installer prints.</li>
      </Numbered>
      <NoteBox>
        <strong>Note</strong> To see the plan without writing anything, end the command with{' '}
        <InlineCode>sh -s -- --dry-run</InlineCode>.
      </NoteBox>
      <Label>To install without prompts (CI or an agent)</Label>
      <p className="mb-3">
        The <InlineCode>--yes</InlineCode> option asks no questions. It uses SQLite, and runs the server and one browser
        worker on this machine.
      </p>
      <CodeBlock label="Terminal">{STEP_1_RUN_THE_INSTALLER_CODE_2}</CodeBlock>
    </>
  );
}

/** The "Step 2: Point your code at the deployment" section. */
function Step2PointYourCodeAtTheDeployment() {
  return (
    <>
      <TopicHeading id="step-2-point-your-code-at-the-deployment">
        Step 2: Point your code at the deployment
      </TopicHeading>
      <p className="mb-3">Set the two values that the installer printed.</p>
      <CodeBlock label="Terminal">{STEP_2_POINT_YOUR_CODE_AT_THE_DEPLOYMENT_CODE}</CodeBlock>
    </>
  );
}

/** The "Step 3: Verify the installation" section. */
function Step3VerifyTheInstallation() {
  return (
    <>
      <TopicHeading id="step-3-verify-the-installation">Step 3: Verify the installation</TopicHeading>
      <CodeBlock label="Terminal">{STEP_3_VERIFY_THE_INSTALLATION_CODE}</CodeBlock>
      <p className="mb-3">
        A new deployment has no browsers yet, so the command prints <InlineCode>No browsers running.</InlineCode>
      </p>
    </>
  );
}

/** The "Deploying to production" section. */
function DeployingToProduction() {
  return (
    <>
      <TopicHeading id="deploying-to-production">Deploying to production</TopicHeading>
      <p className="mb-3">
        The{' '}
        <InlineLink href="https://github.com/oya-browser/oya-browser/tree/main/deployments">
          <InlineCode>deployments</InlineCode> folder
        </InlineLink>{' '}
        of the repository has a production deployment for each platform. In each one, the Oya server runs with Postgres,
        and every browser runs as its own container, task or pod next to it.
      </p>
      <Table
        headers={['Deployment', 'Runs on', 'Browsers run as', 'Database', 'HTTPS']}
        rows={DEPLOYING_TO_PRODUCTION_ROWS}
      />
      <p className="mb-3">To choose a deployment, use the following:</p>
    </>
  );
}

/** The "Deploying to production" section, continued. */
function DeployingToProductionPart2() {
  return (
    <>
      <Bullets>
        <li>
          To try Oya, or for one team, use <InlineCode>docker</InlineCode>.
        </li>
        <li>
          On AWS, use <InlineCode>ecs</InlineCode>. There is no Kubernetes to run, and access is through IAM roles.
        </li>
        <li>
          If you already run Kubernetes, use <InlineCode>k8s</InlineCode>.
        </li>
        <li>
          On Google Cloud, use <InlineCode>gcloud</InlineCode>. It creates the cluster and the database, and then
          applies <InlineCode>k8s</InlineCode>.
        </li>
      </Bullets>
      <p className="mb-3">Every deployment gives the same guarantees:</p>
    </>
  );
}

/** The "Deploying to production" section, continued. */
function DeployingToProductionPart3() {
  return (
    <>
      <Bullets>
        <li>Browsers get no cloud credentials, and nothing outside your network can reach them.</li>
        <li>Secrets are generated on the first deploy, and kept on every redeploy.</li>
        <li>Images are pinned by digest.</li>
        <li>Every browser stops itself at the end of its lifetime.</li>
      </Bullets>
      <Label>To deploy to one Docker host</Label>
      <p className="mb-3">
        Run the following from a checkout of the repository. Replace <InlineCode>oya.example.com</InlineCode> with your
        domain.
      </p>
      <CodeBlock label="Terminal">{DEPLOYING_TO_PRODUCTION_CODE}</CodeBlock>
      <p className="mb-3">
        The <InlineCode>deploy</InlineCode> command prints the URL and the API key of the deployment. The{' '}
        <InlineCode>smoke</InlineCode> command starts a browser, loads a page, and stops the browser.
      </p>
    </>
  );
}

/** The "Deploying to production" section, continued. */
function DeployingToProductionPart4() {
  return (
    <>
      <p className="mb-3">
        Each folder has the same commands: <InlineCode>deploy</InlineCode>, <InlineCode>smoke</InlineCode>,{' '}
        <InlineCode>status</InlineCode>, <InlineCode>keys</InlineCode>, <InlineCode>logs</InlineCode> and{' '}
        <InlineCode>destroy</InlineCode>. For the options of each platform, see the README file in its folder.
      </p>
    </>
  );
}

/** The "Limits and licence" section. */
function LimitsAndLicence() {
  return (
    <>
      <TopicHeading id="limits-and-licence">Limits and licence</TopicHeading>
      <p className="mb-3">
        A self-hosted deployment includes up to five concurrent cloud browsers that Oya launches. Desktop browsers, and
        browsers that you connect yourself, are not counted. To license more capacity, choose{' '}
        <strong>Plan & billing</strong>. HIPAA mode and the BAA are part of the enterprise edition.
      </p>
    </>
  );
}

/** The "Updating a deployment" section. */
function UpdatingADeployment() {
  return (
    <>
      <TopicHeading id="updating-a-deployment">Updating a deployment</TopicHeading>
      <Label>To update</Label>
      <CodeBlock label="Terminal">{UPDATING_A_DEPLOYMENT_CODE}</CodeBlock>
      <p className="mb-3">
        The updater keeps your settings and browser workers, rebuilds, restarts, and waits until the server is ready.
      </p>
      <NoteBox>
        <strong>Note</strong> If the checkout has local edits, the updater stops and changes nothing.
      </NoteBox>
    </>
  );
}

/** The "Next steps" section. */
function NextSteps() {
  return (
    <>
      <TopicHeading id="self-hosting-next-steps">Next steps</TopicHeading>
      <Bullets>
        <li>
          To run your first script against the deployment, see{' '}
          <Jump to="tutorial-connect-your-playwright-code">Tutorial: Connect your Playwright code</Jump>.
        </li>
        <li>
          For databases, cloud runtimes and every setting, see{' '}
          <InlineLink href="https://github.com/oya-browser/oya-browser/blob/main/docs/self-hosting.md">
            the full self-hosting guide
          </InlineLink>
          .
        </li>
        <li>
          To scrape metrics, see <Jump to="api-reference">Reference</Jump>.
        </li>
      </Bullets>
    </>
  );
}

/** The Self-hosting part of the docs. */
export function SelfHostingDocs() {
  return (
    <>
      <SelfHostingOyaBrowser />
      <SelfHostingOyaBrowserPart2 />
      <Prerequisites />
      <Step1RunTheInstaller />
      <Step2PointYourCodeAtTheDeployment />
      <Step3VerifyTheInstallation />
      <DeployingToProduction />
      <DeployingToProductionPart2 />
      <DeployingToProductionPart3 />
      <DeployingToProductionPart4 />
      <LimitsAndLicence />
      <UpdatingADeployment />
      <NextSteps />
    </>
  );
}
