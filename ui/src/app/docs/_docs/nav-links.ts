/**
 * The sidebar's links for each part of the docs: [heading id, label], in page order. One entry per
 * heading a reader would jump to, so the sidebar and the page cannot name different sections.
 */

/** A sidebar link: the id of the heading it goes to, and its label. */
export type NavLink = [string, string];

/** Each part's links, by its slug. */
export const NAV_LINKS: Record<string, NavLink[]> = {
  'getting-started': [
    ['quickstart', 'Overview'],
    ['setting-up', 'Setting up'],
    ['choosing-a-tutorial', 'Choosing a tutorial'],
    ['tutorial-connect-your-playwright-code', 'Tutorial: Connect your Playwright code'],
    ['tutorial-record-a-workflow-with-the-sdk', 'Tutorial: Record a workflow with the SDK'],
    ['tutorial-record-a-workflow-in-the-browser', 'Tutorial: Record a workflow in the browser'],
    ['tutorial-sign-in-to-a-portal', 'Tutorial: Sign in to a portal'],
  ],
  mcp: [
    ['mcp-setup', 'Overview'],
    ['choosing-a-setup', 'Choosing a setup'],
    ['desktop-app', 'Connecting an agent on your computer'],
    ['cloud-mcp', 'Connecting an agent on a server, in a container, or in CI'],
    ['chat', 'Connecting claude.ai, Claude Desktop or ChatGPT'],
    ['what-the-agent-can-do', 'What the agent can do'],
    ['mcp-next-steps', 'Next steps'],
  ],
  playbooks: [
    ['playbooks', 'Overview'],
    ['playbooks-prerequisites', 'Prerequisites'],
    ['step-1-replay-a-playbook', 'Step 1: Replay a playbook'],
    ['step-2-view-the-playbook-in-the-console', 'Step 2: View the playbook in the console'],
    ['playbooks-step-3-clean-up', 'Step 3: Clean up'],
    ['using-variables-and-secrets', 'Using variables and secrets'],
    ['healing', 'How Oya repairs a playbook'],
    ['running-the-generated-code', 'Running the generated code'],
    ['moving-a-playbook-between-projects', 'Moving a playbook between projects'],
    ['running-a-playbook-in-the-background', 'Running a playbook in the background'],
    ['playbooks-api-reference', 'API reference'],
    ['playbooks-next-steps', 'Next steps'],
  ],
  identity: [
    ['personas', 'Overview'],
    ['identity-prerequisites', 'Prerequisites'],
    ['step-1-create-a-profile', 'Step 1: Create a profile'],
    ['step-2-store-a-login', 'Step 2: Store a login'],
    ['step-3-view-the-profile-in-the-console', 'Step 3: View the profile in the console'],
    ['identity-step-4-clean-up', 'Step 4: Clean up'],
    ['choosing-how-a-profile-signs-in', 'Choosing how a profile signs in'],
    ['storing-a-second-factor', 'Storing a second factor'],
    ['solving-captchas', 'Solving CAPTCHAs'],
    ['using-more-than-one-profile', 'Using more than one profile'],
    ['choosing-the-device-of-a-profile', 'Choosing the device of a profile'],
    ['using-a-proxy', 'Using a proxy'],
    ['identity-api-reference', 'API reference'],
    ['identity-next-steps', 'Next steps'],
  ],
  'self-hosting': [
    ['self-hosting', 'Overview'],
    ['self-hosting-prerequisites', 'Prerequisites'],
    ['step-1-run-the-installer', 'Step 1: Run the installer'],
    ['step-2-point-your-code-at-the-deployment', 'Step 2: Point your code at the deployment'],
    ['step-3-verify-the-installation', 'Step 3: Verify the installation'],
    ['deploying-to-production', 'Deploying to production'],
    ['limits-and-licence', 'Limits and licence'],
    ['updating-a-deployment', 'Updating a deployment'],
    ['self-hosting-next-steps', 'Next steps'],
  ],
  api: [
    ['api-reference', 'Overview'],
    ['openapi-document-and-interactive-reference', 'OpenAPI document and interactive reference'],
    ['making-requests', 'Making requests'],
    ['errors', 'Errors'],
    ['sdk-operations', 'SDK operations'],
    ['choosing-where-a-browser-runs', 'Choosing where a browser runs'],
    ['attaching-to-a-running-browser', 'Attaching to a running browser'],
    ['oya-sdk-for-python', 'Oya SDK for Python'],
    ['oya-cli', 'Oya CLI'],
    ['checking-usage-and-limits', 'Checking usage and limits'],
    ['receiving-events-with-webhooks', 'Receiving events with webhooks'],
  ],
};
