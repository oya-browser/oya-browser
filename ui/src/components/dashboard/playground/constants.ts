/** Playground's acceptance and status endpoints return before the browser finishes the task. */
export const RUN_REQUEST_TIMEOUT_MS = 15_000;
/** Bounded waits let a newly opened tab finish its first navigation. */
export const TITLE_ATTEMPTS = 12;
/** Delay between title reads, in milliseconds. */
export const TITLE_INTERVAL_MS = 500;
/** Limit the demo to the main document and bound confirmation reads after its single submission. */
export const CAPTCHA_DEMO_LIMITS = { frameStart: 100_000, attempts: 20, intervalMs: 500 };
/** Overall deadline for an interactive SDK example, including opening the tab. */
export const SDK_TIMEOUT_MS = 35_000;
/** Overall deadline once a script uses the agent, which reads and acts on pages step by step. */
export const AGENT_SCRIPT_TIMEOUT_MS = 300_000;
/** What every playbook saved from the playground is called first. */
export const PLAYBOOK_PREFIX = 'playground-';
/** Bound parsing work before building the SDK operation list. */
export const SCRIPT_CHARS = 16_384;
/** Cap each submission's calls and log statements. */
export const SCRIPT_STEPS = 64;
/** Keep the results pane responsive for large tab lists. */
export const OUTPUT_CHARS = 16_384;

/** The editable starting point runs against the browser selected by the user. */
export const STARTER = `const url = "https://oyabrowser.com/docs";
const id = await browser.openTab(url);
const tab = await waitForTab(id);

console.log(tab.title);`;

/** The profile every run uses, so it never has the project's saved logins, and the name of its browsers. */
export const PLAYGROUND_PROFILE = 'SDK Playground';
/** The most browsers a profile may be given. A new one gets 2, and the plan already limits how many run. */
export const PLAYGROUND_PROFILE_CAP = 1000;

/** Two readable panes fit once the workbench itself has this many CSS pixels. */
export const SDK_SPLIT_WIDTH = 720;

/** First retry gives the control plane time to observe the stop. */
const FIRST_CLEANUP_RETRY_MS = 500;
/** Final retry allows a slow teardown to finish. */
const LAST_CLEANUP_RETRY_MS = 1500;
/** Bound the time spent automatically checking an unconfirmed cleanup. */
export const CLEANUP_BACKOFF_MS = [FIRST_CLEANUP_RETRY_MS, LAST_CLEANUP_RETRY_MS] as const;
