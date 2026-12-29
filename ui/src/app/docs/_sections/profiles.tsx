/**
 * Docs: profiles and logins. Covers a profile as one identity, storing a login and a second factor on it, CAPTCHAs, its device and its proxy.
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

/** A sample in the "Step 1: Create a profile" section. */
const STEP_1_CREATE_A_PROFILE_CODE = `import { Oya } from "@oya-ai/browser";

const oya = new Oya();

const profile = await oya.profiles.use("payer-portal");
console.log(profile.id, profile.created);

const browser = await oya.browser.start({ profile });
try {
  await browser.goto("https://example.com");
} finally {
  await browser.stop();
}`;

/** A sample in the "Step 1: Create a profile" section. */
const STEP_1_CREATE_A_PROFILE_CODE_2 = `n-3f0c… true`;

/** A sample in the "Step 2: Store a login" section. */
const STEP_2_STORE_A_LOGIN_CODE = `await profile.setCredentials({
  domain: "portal.example.com",
  username: process.env.PORTAL_USER,
  password: process.env.PORTAL_PASSWORD,
});`;

/** A sample in the "Step 4: Clean up" section. */
const STEP_4_CLEAN_UP_CODE = `await profile.remove();`;

/** The rows of a table in the "Choosing how a profile signs in" section. */
const CHOOSING_HOW_A_PROFILE_SIGNS_IN_ROWS: ReactNode[][] = [
  [
    'Sign in once on the desktop',
    'The site uses SSO or passkeys, or you prefer to sign in by hand',
    'Pair Oya Desktop and sign in there. The cookies move to your cloud browsers.',
  ],
  [
    'Store the login',
    'The portal ends the session between runs',
    <InlineCode key="1-2">{'profile.setCredentials({ domain, username, password })'}</InlineCode>,
  ],
  [
    'Copy cookies',
    'You already have a signed-in profile',
    <InlineCode key="2-2">oya.profiles.copyCookies(fromId, toId)</InlineCode>,
  ],
];

/** A sample in the "Storing a second factor" section. */
const STORING_A_SECOND_FACTOR_CODE = `await profile.setMfa({ type: "totp", secret: process.env.PORTAL_TOTP });`;

/** The rows of a table in the "Storing a second factor" section. */
const STORING_A_SECOND_FACTOR_ROWS: ReactNode[][] = [
  [<InlineCode key="0-0">totp</InlineCode>, 'Generated locally from the seed.'],
  [
    <span key="1-0">
      <InlineCode>email</InlineCode>, SMS
    </span>,
    'Polled from a relay URL that you supply.',
  ],
  ['Push approval', 'A person finishes it in the live view.'],
];

/** A sample in the "Storing a second factor" section. */
const STORING_A_SECOND_FACTOR_CODE_2 = `const result = await browser.completeMfa();
if (!result.completed) console.log(result.liveViewUrl);`;

/** A sample in the "Solving CAPTCHAs" section. */
const SOLVING_CAPTCHAS_CODE = `const browser = await oya.browser.start({ profile, captcha: "auto" });
const result = await browser.solveCaptcha();`;

/** The rows of a table in the "Solving CAPTCHAs" section. */
const SOLVING_CAPTCHAS_ROWS: ReactNode[][] = [
  ['Free', '10'],
  ['Starter', '500 in each billing period'],
  ['Growth', '5,000 in each billing period'],
];

/** The rows of a table in the "Using more than one profile" section. */
const USING_MORE_THAN_ONE_PROFILE_ROWS: ReactNode[][] = [
  [
    'Browsers at once on one profile',
    '2 for a named profile. No cap on the default profile.',
    <InlineCode key="0-2">{'profile.update({ maxConcurrent: 4 })'}</InlineCode>,
  ],
  ['Proxy', 'Assigned when the browser connects.', <InlineCode key="1-2">profile.pinProxy(proxyId)</InlineCode>],
  [
    'Guidance added to the prompt of the agent',
    'None.',
    <span key="2-2">
      <InlineCode>{'profile.update({ agentInstructions: "…" })'}</InlineCode>, up to 4,000 characters
    </span>,
  ],
];

/** A sample in the "Choosing the device of a profile" section. */
const CHOOSING_THE_DEVICE_OF_A_PROFILE_CODE = `const profile = await oya.profiles.create({
  name: "us-desktop",
  prefs: { platform: "Win32", timezone: "America/New_York" },
});`;

/** The rows of a table in the "Choosing the device of a profile" section. */
const CHOOSING_THE_DEVICE_OF_A_PROFILE_ROWS: ReactNode[][] = [
  [
    <InlineCode key="0-0">oya.profiles.options()</InlineCode>,
    'Lists the platforms, and the timezones and locales that each platform can claim.',
  ],
  [
    <InlineCode key="1-0">oya.profiles.preview(prefs)</InlineCode>,
    'Returns the fingerprint that a set of choices produces. Saves nothing.',
  ],
];

/** A sample in the "Using a proxy" section. */
const USING_A_PROXY_CODE = `const proxy = await oya.proxies.create({
  url: "http://user:pass@1.2.3.4:8080",
  geo: "us",
  kind: "datacenter",
});
await oya.profiles.pinProxy(profile.id, proxy.id);`;

/** A sample in the "API reference" section. */
const API_REFERENCE_CODE = `const profile = await oya.profiles.use("string");`;

/** The rows of a table in the "API reference" section. */
const API_REFERENCE_ROWS: ReactNode[][] = [
  [
    <InlineCode key="0-0">name</InlineCode>,
    'string',
    'Yes',
    <span key="0-3">
      The name of the profile, 1 to 100 characters. The names <InlineCode>default</InlineCode> and{' '}
      <InlineCode>auto</InlineCode> are reserved.
    </span>,
  ],
];

/** The rows of a table in the "API reference" section. */
const API_REFERENCE_ROWS_2: ReactNode[][] = [
  [<InlineCode key="0-0">id</InlineCode>, 'string', 'The profile ID.'],
  [<InlineCode key="1-0">name</InlineCode>, 'string', 'The name that you passed.'],
  [
    <InlineCode key="2-0">created</InlineCode>,
    'boolean',
    <span key="2-2">
      <InlineCode>true</InlineCode> when this call created the profile.
    </span>,
  ],
];

/** The rows of a table in the "API reference" section. */
const API_REFERENCE_ROWS_3: ReactNode[][] = [
  [
    '400',
    <InlineCode key="0-1">invalid_request</InlineCode>,
    'The name is empty, longer than 100 characters, or reserved.',
  ],
  [
    '409',
    <InlineCode key="1-1">profile_name_conflict</InlineCode>,
    'More than one profile has this name. Rename one, or pass its ID instead.',
  ],
];

/** The "Working with profiles" section. */
function WorkingWithProfiles() {
  return (
    <>
      <SectionHeading id="personas">Working with profiles</SectionHeading>
      <p className="mb-3">
        A profile is one identity: a device fingerprint, a cookie jar and a proxy, bound together for its life. When you
        start a browser with a profile, a site sees the same device returning, already signed in. This topic shows how
        to create a profile, store a login on it, and start a browser as it.
      </p>
      <NoteBox>
        <strong>Note</strong> The REST API and older code call a profile a <em>persona</em>.{' '}
        <InlineCode>oya.personas</InlineCode> and <InlineCode>oya.profiles</InlineCode> are the same object.
      </NoteBox>
      <p className="mb-3">
        Every Oya browser runs as one consistent device, and there is nothing to configure. Sites can still require
        verification or block automation.
      </p>
    </>
  );
}

/** The "Working with profiles" section, continued. */
function WorkingWithProfilesPart2() {
  return (
    <>
      <Label>Topics</Label>
      <Bullets>
        <li>
          <InlineLink href="#identity-prerequisites">Prerequisites</InlineLink>
        </li>
        <li>
          <InlineLink href="#step-1-create-a-profile">Step 1: Create a profile</InlineLink>
        </li>
        <li>
          <InlineLink href="#step-2-store-a-login">Step 2: Store a login</InlineLink>
        </li>
        <li>
          <InlineLink href="#step-3-view-the-profile-in-the-console">
            Step 3: View the profile in the console
          </InlineLink>
        </li>
        <li>
          <InlineLink href="#identity-step-4-clean-up">Step 4: Clean up</InlineLink>
        </li>
        <li>
          <InlineLink href="#choosing-how-a-profile-signs-in">Choosing how a profile signs in</InlineLink>
        </li>
        <li>
          <InlineLink href="#storing-a-second-factor">Storing a second factor</InlineLink>
        </li>
        <li>
          <InlineLink href="#solving-captchas">Solving CAPTCHAs</InlineLink>
        </li>
        <li>
          <InlineLink href="#using-more-than-one-profile">Using more than one profile</InlineLink>
        </li>
        <li>
          <InlineLink href="#choosing-the-device-of-a-profile">Choosing the device of a profile</InlineLink>
        </li>
        <li>
          <InlineLink href="#using-a-proxy">Using a proxy</InlineLink>
        </li>
        <li>
          <InlineLink href="#identity-api-reference">API reference</InlineLink>
        </li>
        <li>
          <InlineLink href="#identity-next-steps">Next steps</InlineLink>
        </li>
      </Bullets>
    </>
  );
}

/** The "Prerequisites" section. */
function Prerequisites() {
  return (
    <>
      <TopicHeading id="identity-prerequisites">Prerequisites</TopicHeading>
      <p className="mb-3">Before you begin, you must have the following:</p>
      <Bullets>
        <li>
          The project API key in the <InlineCode>OYA_API_KEY</InlineCode> environment variable, and the SDK installed
          with <InlineCode>npm install @oya-ai/browser</InlineCode>.
        </li>
        <li>For Step 2: the username and password of the site, in environment variables.</li>
      </Bullets>
    </>
  );
}

/** The "Step 1: Create a profile" section. */
function Step1CreateAProfile() {
  return (
    <>
      <TopicHeading id="step-1-create-a-profile">Step 1: Create a profile</TopicHeading>
      <p className="mb-3">
        The following code example shows how to get a profile by name, and start a browser as that profile. The first
        call creates the profile. The same name returns the same profile on every later run.
      </p>
      <CodeBlock label="JavaScript">{STEP_1_CREATE_A_PROFILE_CODE}</CodeBlock>
      <p className="mb-3">The output is similar to the following.</p>
      <CodeBlock label="Output" plain>
        {STEP_1_CREATE_A_PROFILE_CODE_2}
      </CodeBlock>
      <p className="mb-3">
        <InlineCode>created</InlineCode> is <InlineCode>true</InlineCode> on the first run and{' '}
        <InlineCode>false</InlineCode> on later runs.
      </p>
      <WarnBox>
        <strong>Important</strong> Names match exactly. <InlineCode>prod</InlineCode> and <InlineCode>Prod</InlineCode>{' '}
        are two profiles. If <InlineCode>created</InlineCode> is <InlineCode>true</InlineCode> when you did not expect
        it, check the name for a typo.
      </WarnBox>
      <p className="mb-3">
        Every project also has a default profile. <InlineCode>start()</InlineCode> with no profile uses the default
        profile.
      </p>
    </>
  );
}

/** The "Step 2: Store a login" section. */
function Step2StoreALogin() {
  return (
    <>
      <TopicHeading id="step-2-store-a-login">Step 2: Store a login</TopicHeading>
      <p className="mb-3">
        The following code example shows how to store the login of one site on the profile. A browser that runs as the
        profile then signs in to that site by itself.
      </p>
      <CodeBlock label="JavaScript">{STEP_2_STORE_A_LOGIN_CODE}</CodeBlock>
      <NoteBox>
        <strong>Note</strong> A stored password is sealed at rest and is never read back. The model never sees it. The
        sign-in tool of the agent types it.
      </NoteBox>
    </>
  );
}

/** The "Step 3: View the profile in the console" section. */
function Step3ViewTheProfileInTheConsole() {
  return (
    <>
      <TopicHeading id="step-3-view-the-profile-in-the-console">Step 3: View the profile in the console</TopicHeading>
      <Label>To view a profile (console)</Label>
      <Numbered>
        <li>
          Open the Oya console at{' '}
          <InlineLink href="https://oyabrowser.com/dashboard">https://oyabrowser.com/dashboard</InlineLink>.
        </li>
        <li>
          In the navigation pane, choose <strong>Profiles</strong>.
        </li>
        <li>
          Find the profile in the list. The <strong>Saved sites</strong> column shows the sites it can sign in to, and
          the <strong>Running</strong> column shows its browsers.
        </li>
      </Numbered>
      <Figure
        src="/docs/console-profiles.png"
        alt={
          'The Profiles page of the Oya console, listing the Default profile and a named profile, each with its saved sites, running browsers, device and exit.'
        }
      />
      <p className="mb-3">
        To create a profile in the console instead, choose <strong>New profile</strong>.
      </p>
    </>
  );
}

/** The "Step 4: Clean up" section. */
function Step4CleanUp() {
  return (
    <>
      <TopicHeading id="identity-step-4-clean-up">Step 4: Clean up</TopicHeading>
      <p className="mb-3">
        The following code example shows how to delete a profile with its cookies, logins and second factors.
      </p>
      <CodeBlock label="JavaScript">{STEP_4_CLEAN_UP_CODE}</CodeBlock>
      <p className="mb-3">
        You cannot delete the default profile, or a profile that has a running browser. If you use the same name again,
        you get the same device with nothing stored on it.
      </p>
    </>
  );
}

/** The "Choosing how a profile signs in" section. */
function ChoosingHowAProfileSignsIn() {
  return (
    <>
      <TopicHeading id="choosing-how-a-profile-signs-in">Choosing how a profile signs in</TopicHeading>
      <Table headers={['Method', 'Use it when', 'How']} rows={CHOOSING_HOW_A_PROFILE_SIGNS_IN_ROWS} />
    </>
  );
}

/** The "Storing a second factor" section. */
function StoringASecondFactor() {
  return (
    <>
      <TopicHeading id="storing-a-second-factor">Storing a second factor</TopicHeading>
      <p className="mb-3">The following code example shows how to store a TOTP seed on the profile.</p>
      <CodeBlock label="JavaScript">{STORING_A_SECOND_FACTOR_CODE}</CodeBlock>
      <Table headers={['Type', 'How the code arrives']} rows={STORING_A_SECOND_FACTOR_ROWS} />
      <p className="mb-3">
        The following code example shows how to answer a second-factor prompt, and what to do when nothing can answer
        it.
      </p>
      <CodeBlock label="JavaScript">{STORING_A_SECOND_FACTOR_CODE_2}</CodeBlock>
      <p className="mb-3">A TOTP seed is sealed in the same way as a password, and its use is audited.</p>
    </>
  );
}

/** The "Solving CAPTCHAs" section. */
function SolvingCaptchas() {
  return (
    <>
      <TopicHeading id="solving-captchas">Solving CAPTCHAs</TopicHeading>
      <p className="mb-3">
        The following code example shows how to solve CAPTCHAs as they appear, and how to solve one on request.
      </p>
      <CodeBlock label="JavaScript">{SOLVING_CAPTCHAS_CODE}</CodeBlock>
      <p className="mb-3">
        <InlineCode>solveCaptcha()</InlineCode> returns <InlineCode>{'{ solved, method }'}</InlineCode>. On Oya Cloud, a
        project with no solver key has solves included with its plan, for reCAPTCHA and Turnstile.
      </p>
      <Table headers={['Plan', 'Included solves']} rows={SOLVING_CAPTCHAS_ROWS} />
      <p className="mb-3">hCaptcha requires your own CapSolver key.</p>
      <WarnBox>
        <strong>Important</strong> Automated solving conflicts with the terms of service of some sites. Sessions that
        used it are recorded in the audit trail.
      </WarnBox>
    </>
  );
}

/** The "Using more than one profile" section. */
function UsingMoreThanOneProfile() {
  return (
    <>
      <TopicHeading id="using-more-than-one-profile">Using more than one profile</TopicHeading>
      <p className="mb-3">
        One account seen from many devices looks like a bot farm. One device on many accounts looks like a device farm.
        To avoid both, give each account its own profile.
      </p>
      <Table headers={['Setting', 'Default', 'To change it']} rows={USING_MORE_THAN_ONE_PROFILE_ROWS} />
      <p className="mb-3">
        A start beyond the cap is refused with status 429. To spread starts across profiles, call{' '}
        <InlineCode>{'oya.browser.start({ profile: "auto" })'}</InlineCode>, which picks the least recently used profile
        that is under its cap.
      </p>
      <p className="mb-3">
        The device of a profile never changes. For a different device, create another profile.{' '}
        <InlineCode>oya.profiles.clone(id)</InlineCode> creates a profile with the same kind of device, a fresh identity
        and an empty cookie jar.
      </p>
    </>
  );
}

/** The "Choosing the device of a profile" section. */
function ChoosingTheDeviceOfAProfile() {
  return (
    <>
      <TopicHeading id="choosing-the-device-of-a-profile">Choosing the device of a profile</TopicHeading>
      <p className="mb-3">The device is chosen when a profile is created.</p>
      <WarnBox>
        <strong>Important</strong> The device of a profile never changes. For a different device, create another
        profile.
      </WarnBox>
      <p className="mb-3">
        The following code example shows how to create a profile that is a Windows desktop in New York.
      </p>
      <CodeBlock label="JavaScript">{CHOOSING_THE_DEVICE_OF_A_PROFILE_CODE}</CodeBlock>
      <Table headers={['Operation', 'Description']} rows={CHOOSING_THE_DEVICE_OF_A_PROFILE_ROWS} />
    </>
  );
}

/** The "Using a proxy" section. */
function UsingAProxy() {
  return (
    <>
      <TopicHeading id="using-a-proxy">Using a proxy</TopicHeading>
      <p className="mb-3">
        A profile can use an HTTP, HTTPS or SOCKS5 proxy. All traffic of the browser goes through the proxy.
      </p>
      <NoteBox>
        <strong>Note</strong> A proxy that requires a username and a password must be HTTP or HTTPS.
      </NoteBox>
      <p className="mb-3">The following code example shows how to add a proxy and pin a profile to it.</p>
      <CodeBlock label="JavaScript">{USING_A_PROXY_CODE}</CodeBlock>
      <p className="mb-3">
        Oya matches the timezone and the locale to the location of the proxy, and reports a mismatch. To dial each proxy
        and learn its exit IP address, call <InlineCode>oya.proxies.check()</InlineCode>.
      </p>
    </>
  );
}

/** The "API reference" section. */
function ApiReference() {
  return (
    <>
      <TopicHeading id="identity-api-reference">API reference</TopicHeading>
      <StepHeading id="use">use</StepHeading>
      <p className="mb-3">Returns the profile with this name. Creates the profile the first time.</p>
      <Label>Request syntax</Label>
      <CodeBlock label="JavaScript">{API_REFERENCE_CODE}</CodeBlock>
      <Label>Parameters</Label>
      <Table headers={['Name', 'Type', 'Required', 'Description']} rows={API_REFERENCE_ROWS} />
      <Label>Returns</Label>
      <p className="mb-3">
        A <InlineCode>Profile</InlineCode> object.
      </p>
      <Table headers={['Property', 'Type', 'Description']} rows={API_REFERENCE_ROWS_2} />
      <Label>Errors</Label>
      <Table headers={['Status', 'Code', 'Cause']} rows={API_REFERENCE_ROWS_3} />
    </>
  );
}

/** The "Next steps" section. */
function NextSteps() {
  return (
    <>
      <TopicHeading id="identity-next-steps">Next steps</TopicHeading>
      <Bullets>
        <li>
          To sign in to a portal from start to finish, see{' '}
          <Jump to="tutorial-sign-in-to-a-portal">Tutorial: Sign in to a portal</Jump>.
        </li>
        <li>
          To learn what the device of a profile looks like to a site, see{' '}
          <Jump to="personas">Working with profiles</Jump>.
        </li>
        <li>
          To replay a task that signs in, see <Jump to="playbooks">Working with playbooks</Jump>.
        </li>
      </Bullets>
    </>
  );
}

/** The Profiles and logins part of the docs. */
export function ProfilesDocs() {
  return (
    <>
      <WorkingWithProfiles />
      <WorkingWithProfilesPart2 />
      <Prerequisites />
      <Step1CreateAProfile />
      <Step2StoreALogin />
      <Step3ViewTheProfileInTheConsole />
      <Step4CleanUp />
      <ChoosingHowAProfileSignsIn />
      <StoringASecondFactor />
      <SolvingCaptchas />
      <UsingMoreThanOneProfile />
      <ChoosingTheDeviceOfAProfile />
      <UsingAProxy />
      <ApiReference />
      <NextSteps />
    </>
  );
}
