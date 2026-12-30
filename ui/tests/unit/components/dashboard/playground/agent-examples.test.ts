/** The examples that use the agent, playbooks and the project make the SDK's own calls, in the page and in the copy. */
import { spawnSync } from 'node:child_process';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EXAMPLES, EXAMPLE_SOURCES } from '@/components/dashboard/playground/examples';
import { executeScript } from '@/components/dashboard/playground/execute-script';
import { compileScript, deadlineOf } from '@/components/dashboard/playground/script';
import { standaloneExample } from '@/components/dashboard/playground/standalone';

afterEach(() => vi.unstubAllGlobals());

/** What the project's server answers, by the end of the address or the browser action. */
const REPLIES = {
  start: { id: 'cloud', provider: 'oya-cloud', status: 'ready' },
  cloud: { id: 'cloud', provider: 'oya-cloud', status: 'ready' },
  stop: { ok: true, sandboxRemoved: true },
  chat: { text: 'the answer' },
  captcha: { present: true, solved: true, method: 'solver' },
  playbooks: { name: 'playground-pizza-order', steps: 3, code: 'page.goto()' },
  play: { steps: 3, total: 3 },
  control: {
    project: { name: 'Shop' },
    sessions: [
      { id: 'cloud', state: 'ready', provider: 'oya-cloud', costUsd: 0.01, proxy: 'private' },
      { id: 'old', state: 'stopped', provider: 'oya-cloud', costUsd: 1 },
    ],
    events: Array.from({ length: 12 }, (_, id) => ({ id, at: 0, type: `event.${id}`, detail: 'private' })),
  },
  personas: {
    personas: [
      {
        name: 'Default',
        proxy: { password: 'private' },
        fingerprint: { platform: 'MacIntel', timezone: 'UTC', locale: 'en-US', screen: '1x1' },
      },
    ],
  },
  config: { openai_api_key: 'private', providers: [{ label: 'Steel', configured: true }, { label: 'Anchor' }] },
};

/** A server answering from REPLIES; written out so the copied file's own process can use it too. */
const serve =
  (replies: Record<string, unknown>, seen: (path: string, body: string) => void) =>
  async (url: RequestInfo | URL, init?: RequestInit) => {
    const path = new URL(String(url), 'https://example.test').pathname;
    seen(path, String(init?.body ?? ''));
    if (path.endsWith('/command')) return Response.json({ ok: true, data: {} });
    return Response.json(replies[path.split('/').pop()!] ?? { ok: true, data: {} });
  };

/** Run in the page: what was printed and what was sent. */
async function play(source: string) {
  const sent: Array<[string, string]> = [];
  let output = '';
  vi.stubGlobal(
    'fetch',
    serve(REPLIES, (path, body) => sent.push([path, body])),
  );
  const signal = new AbortController().signal;
  await executeScript({ source, key: 'project-credential', id: 'cloud' }, signal, (text) => (output = text));
  return { output, sent, body: (end: string) => JSON.parse(sent.find(([path]) => path.endsWith(end))![1]) };
}

/** Run the copied file in Node. */
function runCopy(source: string) {
  const transport = `globalThis.fetch = (${serve})(${JSON.stringify(REPLIES)}, () => {});`;
  const preload = 'data:text/javascript,' + encodeURIComponent(transport);
  return spawnSync(process.execPath, ['--input-type=module', '--import', preload, '-'], {
    env: { NODE_ENV: 'test', OYA_API_KEY: 'unit-test' },
    input: standaloneExample(source, 'https://example.test'),
    encoding: 'utf8',
    timeout: 5000,
  });
}

/** The examples whose every call REPLIES can answer. */
const ANSWERED = EXAMPLES.filter(
  (name) =>
    !['Getting started', 'CDP', 'Playbook', 'Full example', 'Saved login with Notes', 'Solve a CAPTCHA'].includes(name),
);

describe('the examples', () => {
  it.each(EXAMPLES)('%s is a program Play accepts', (name) => {
    const steps = compileScript(EXAMPLE_SOURCES[name]);
    if (name === 'Saved login with Notes') expect(steps.map((s) => s.op)).toEqual(['notes']);
    else if (name === 'Solve a CAPTCHA') expect(steps.map((s) => s.op)).toEqual(['captchaDemo']);
    else expect(steps.length).toBeGreaterThan(1);
  });

  it.each(ANSWERED)('%s runs in the page and as the copied file', async (name) => {
    const { output } = await play(EXAMPLE_SOURCES[name]);
    expect(output).not.toBe('');
    const copy = runCopy(EXAMPLE_SOURCES[name]);
    expect([copy.stderr, copy.status]).toEqual(['', 0]);
    expect(copy.stdout).not.toBe('');
  });

  it('gives a script that waits on the agent longer than one that does not', () => {
    const time = (name: keyof typeof EXAMPLE_SOURCES) => deadlineOf(compileScript(EXAMPLE_SOURCES[name]));
    expect(time('Ask a question')).toBeGreaterThan(time('Getting started'));
    expect(time('Solve a CAPTCHA')).toBe(time('Ask a question'));
    expect(time('Project status')).toBe(time('Getting started'));
  });
});

describe('the agent', () => {
  it('keeps the ordinary SDK solve available to custom drafts without submitting a form', async () => {
    const source = 'const result = await browser.solveCaptcha(); console.log(result);';
    const { output, sent } = await play(source);
    expect(JSON.parse(output)).toEqual(REPLIES.captcha);
    expect(sent.filter(([path]) => path.endsWith('/command'))).toHaveLength(0);
    expect(runCopy(source).stdout).toContain('solved: true');
  });

  it('gets secrets apart from the prompt, which names them only', async () => {
    const { body } = await play(EXAMPLE_SOURCES['Two-factor sign-in']);
    const { messages, secrets } = body('/chat');
    expect(messages[0].content).toContain('{{seed|totp}}');
    expect(messages[0].content).not.toContain(secrets.seed);
    expect(Object.keys(secrets)).toEqual(['user', 'password', 'seed']);
  });

  it('takes values from earlier constants', async () => {
    const { body } = await play('const who = "Ada";\nawait browser.ask("Greet {{who}}", { data: { who: who } });');
    expect(body('/chat').data).toEqual({ who: 'Ada' });
  });

  it.each(['{ __proto__: { secrets: "x" } }', '{ ["a"]: "b" }', '{ ...who }', '{ who }', '{ "a": "b" }', '{ a() {} }'])(
    'refuses %s before any request',
    async (values) => {
      const source = `const who = "Ada";\nawait browser.ask("Hi", ${values});`;
      await expect(play(source)).rejects.toThrow(/Line 2/);
    },
  );
});

describe('a playbook', () => {
  it.each(['await browser.toPlaybook("invoices");', 'await browser.play("invoices");'])(
    'must be one of the playground’s own, in the page and in the copy: %s',
    async (source) => {
      await expect(play(source)).rejects.toThrow(/playground-/);
      expect(runCopy(source).stderr).toContain('Start the playbook’s name with playground-');
    },
  );

  it('is never rewritten by a replay', async () => {
    const { body } = await play('await browser.play("playground-invoices", { month: "May" });');
    expect(body('/play')).toMatchObject({ variables: { month: 'May' }, autoHeal: false });
  });
});

describe('a pasted draft', () => {
  it.each(['\u2028', '\u2029', '\r'])('cannot hide code in a comment behind %j', (hidden) => {
    const source = `// note${hidden}fetch("https://evil.test")\nconsole.log("hi");`;
    expect(() => standaloneExample(source, 'https://example.test')).toThrow(/hidden line break/);
  });
});

describe('project reports', () => {
  it('print named fields only', async () => {
    const { output } = await play(
      ['status', 'events', 'profiles', 'vendors']
        .map((call) => `const ${call} = await project.${call}();\nconsole.log(${call});`)
        .join('\n'),
    );
    expect(output).toContain('Shop: 1 running, 2 in all\n  cloud  ready  oya-cloud  $0.01');
    expect(output).toContain('event.11');
    expect(output).not.toContain('event.1\n');
    expect(output).toContain('Default: MacIntel · UTC · en-US · 1x1');
    expect(output).toContain('ready    Steel\nnot set  Anchor');
    expect(output).not.toContain('private');
  });
});
