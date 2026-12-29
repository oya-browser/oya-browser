/**
 * Unit tests for the desktop's error reporting (src/main/app/sentry.ts): when it starts, what it is told to collect
 * and where its renderer side goes, and that a handled failure reaches it with its real cause.
 */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  reportMcpIssue,
  reportError,
  reportRecovery,
  reporting,
  sentryOptions,
  startSentry,
} from '../../../../src/main/app/sentry.ts';

/** A stand-in SDK that records init() and captureException(), and names each integration it makes. */
function fakeSdk(): any {
  const named = (name: string) => () => ({ name });
  const sdk: any = { inits: [], captured: [], IPCMode: { Classic: 1, Protocol: 2, Both: 3 } };
  sdk.init = (options: unknown) => sdk.inits.push(options);
  sdk.captureException = (error: unknown, hint: unknown) => sdk.captured.push({ error, hint });
  for (const key of ['sentryMinidump', 'onUncaughtException', 'onUnhandledRejection', 'electronContext'])
    sdk[`${key}Integration`] = named(key);
  for (const key of ['childProcess', 'mainProcessSession', 'preloadInjection', 'linkedErrors', 'dedupe'])
    sdk[`${key}Integration`] = named(key);
  for (const key of ['normalizePaths', 'functionToString']) sdk[`${key}Integration`] = named(key);
  sdk.captureEvent = (event: unknown) => sdk.captured.push(event);
  sdk.dedupeIntegration = () => ({ name: 'dedupe', processEvent: () => null });
  return sdk;
}

/** The shell's session, as the composition root hands it over. */
const SHELL = { name: 'default' } as any;
/** A setup that may report. */
const SETUP = { dsn: 'https://key@o1.ingest.sentry.io/2', env: {}, release: '1.2.3', shellSession: () => SHELL };

describe('desktop error reporting', () => {
  let sdk: any;
  beforeEach(() => {
    sdk = fakeSdk();
    startSentry(sdk, { ...SETUP, dsn: '' });
  });

  it('stays off in a build without a DSN: open-source and self-hosted builds send nothing', () => {
    assert.equal(startSentry(sdk, { ...SETUP, dsn: '' }), false);
    reportError(new Error('x'), { area: 'test' });
    assert.deepEqual([sdk.inits.length, sdk.captured.length, reporting()], [0, 0, false]);
  });

  it('stays off in a governed browser, whose operator decides what leaves it', () => {
    assert.equal(startSentry(sdk, { ...SETUP, env: { OYA_GOVERNANCE: '{}' } }), false);
    assert.equal(sdk.inits.length, 0);
  });

  it('starts with this build’s DSN and release when allowed', () => {
    assert.equal(startSentry(sdk, SETUP), true);
    const [options] = sdk.inits;
    assert.deepEqual(
      [options.dsn, options.release, options.environment, reporting()],
      [SETUP.dsn, '1.2.3', 'desktop', true],
    );
  });

  it('reaches only the shell: classic IPC, the default session, and no integration that attaches to pages', () => {
    const options: any = sentryOptions(sdk, SETUP);
    assert.equal(options.ipcMode, 1);
    assert.deepEqual(options.getSessions(), [SHELL]);
    assert.deepEqual(
      [options.getRendererName({ session: SHELL }), options.getRendererName({ session: {} })],
      ['shell', 'renderer'],
    );
    assert.equal(options.defaultIntegrations, false);
    const names = options.integrations.map((i: any) => i.name);
    for (const banned of ['rendererEventLoopBlock', 'electronBreadcrumbs', 'electronNet', 'console', 'screenshots'])
      assert.ok(!names.includes(banned), banned);
    assert.ok(names.includes('sentryMinidump'));
  });

  it('sends no crash dump of a page as the SDK tags it live, and still sends the shell’s', () => {
    const options: any = sentryOptions(sdk, SETUP);
    const crash = (contents: unknown) =>
      options.beforeSend({ platform: 'native', tags: { 'event.process': options.getRendererName(contents) } });
    assert.equal(crash({ session: {} }), null);
    assert.notEqual(crash({ session: SHELL }), null);
  });

  it('counts every recovered stuck page, even two alike, and says nothing while reporting is off', () => {
    reportRecovery();
    assert.equal(sdk.captured.length, 0);
    startSentry(sdk, SETUP);
    reportRecovery();
    reportRecovery();
    const dedupe = sdk.inits[0].integrations.find((i: any) => i.name === 'dedupe');
    assert.deepEqual(
      sdk.captured.map((event: any) => dedupe.processEvent(sdk.inits[0].beforeSend(event)).message),
      ['Hung page, recovered by Reload', 'Hung page, recovered by Reload'],
    );
  });

  it('ends a stuck renderer even when the report of it cannot be sent', () => {
    startSentry(sdk, SETUP);
    sdk.captureEvent = () => {
      throw Error('unavailable');
    };
    assert.doesNotThrow(reportRecovery);
  });

  it('collects nothing personal and keeps the app’s own handler for uncaught errors', () => {
    const options: any = sentryOptions(sdk, SETUP);
    assert.deepEqual([options.dataCollection.cookies, options.dataCollection.userInfo], [false, false]);
    assert.equal(options.beforeBreadcrumb({ category: 'ui.click' }), null);
    assert.equal(typeof options.onFatalError, 'function');
  });

  it('reports a handled failure with its real cause and where it happened', () => {
    startSentry(sdk, SETUP);
    const cause = Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' });
    reportError(cause, { area: 'import-library', part: 'History' });
    assert.deepEqual(sdk.captured, [{ error: cause, hint: { tags: { area: 'import-library', part: 'History' } } }]);
  });
});

describe('handled local MCP outcomes', () => {
  const call = {
    kind: 'tool',
    tool: 'browser_eval',
    outcome: 'error',
    reason: 'browser_error',
    duration_ms: 155,
  } as const;
  it('retains consecutive identical MCP failures and keeps deduplication for other reports', () => {
    const sdk = fakeSdk();
    startSentry(sdk, SETUP);
    reportMcpIssue(call);
    reportMcpIssue(call);
    const dedupe = sdk.inits[0].integrations.find((i) => i.name === 'dedupe');
    assert.equal(sdk.captured.length, 2);
    assert.notEqual(sdk.captured[0], sdk.captured[1]);
    for (const event of sdk.captured) assert.equal(dedupe.processEvent(event), event);
    assert.equal(dedupe.processEvent({ message: 'ordinary' }), null);
  });

  it('rebuilds the final event without attached data, credentials or raw errors', () => {
    const sdk = fakeSdk();
    startSentry(sdk, SETUP);
    reportMcpIssue(call);
    const item = sdk.captured[0];
    const dirty = {
      ...item,
      user: { id: 'private' },
      message: 'private',
      extra: { secret: 'private' },
      request: { url: 'private' },
      breadcrumbs: [{ message: 'private' }],
      contexts: { page: { title: 'private' } },
      tags: { ...item.tags, account: 'private' },
    };
    const event = sdk.inits[0].beforeSend(dirty);
    assert.ok(!JSON.stringify(event).includes('private'));
    assert.deepEqual(event.fingerprint, ['local_mcp', 'tool', 'browser_eval', 'browser_error']);
    assert.equal(event.message, 'Local MCP · browser_eval · Browser error');
    assert.equal(event.release, SETUP.release);
    assert.equal(event.environment, 'desktop');
  });

  it('keeps viewport refusals separate from unknown screenshot errors and removes extra data', () => {
    const sdk = fakeSdk();
    startSentry(sdk, SETUP);
    const shot = { ...call, tool: 'screenshot' };
    reportMcpIssue({ ...shot, reason: 'viewport_mismatch' });
    reportMcpIssue(shot);
    reportMcpIssue({ ...shot, outcome: 'ok', reason: undefined });
    assert.equal(sdk.captured.length, 2);
    const event = sdk.inits[0].beforeSend({ ...sdk.captured[0], extra: { image: 'private' }, message: 'private' });
    assert.deepEqual(event.fingerprint, ['local_mcp', 'tool', 'screenshot', 'viewport_mismatch']);
    assert.equal(event.message, 'Local MCP · screenshot · Viewport exceeds capture area');
    assert.equal(event.level, 'info');
    assert.doesNotMatch(JSON.stringify(event), /private/);
    assert.equal(sdk.captured[1].message, 'Local MCP · screenshot · Browser error');
    assert.equal(sdk.captured[1].level, 'error');
  });

  for (const [tool, reason, title, level] of [
    ['screenshot', 'browser_not_ready', 'Browser not ready', 'info'],
    ['screenshot', 'tab_unavailable', 'Target tab unavailable', 'info'],
    ['screenshot', 'empty_capture', 'Native capture returned no pixels', 'error'],
    ['screenshot', 'capture_timeout', 'Native capture timeout', 'error'],
    ['browser_eval', 'invalid_expression', 'Invalid expression', 'info'],
    ['browser_eval', 'json_result_too_large', 'JSON result too large', 'info'],
    ['browser_eval', 'browser_error', 'Browser error', 'error'],
    ['browser_eval', 'expression_failed', 'Expression failed', 'info'],
    ['navigate', 'load_failed', 'Page failed to load', 'info'],
    ['click', 'password_lock', 'Password lock', 'info'],
    ['list_tabs', 'browser_not_ready', 'Browser not ready', 'info'],
    ['list_tabs', 'browser_error', 'Browser error', 'error'],
    ['open_tab', 'browser_not_ready', 'Browser not ready', 'info'],
    ['open_tab', 'address_rejected', 'Address rejected', 'info'],
    ['open_tab', 'tab_protection_failed', 'Tab protection failed', 'error'],
    ['open_tab', 'browser_error', 'Browser error', 'error'],
    ['read_console', 'tab_unavailable', 'Target tab unavailable', 'info'],
    ['read_console', 'browser_not_ready', 'Browser not ready', 'info'],
    ['read_network', 'tab_unavailable', 'Target tab unavailable', 'info'],
    ['read_console', 'unknown', 'Unknown cause', 'error'],
    ['switch_tab', 'tab_not_found', 'Tab not found', 'info'],
    ['switch_tab', 'tab_access_refused', 'Tab access refused', 'info'],
    ['browser_native_click', 'native_input_unavailable', 'Native input unavailable', 'info'],
    ['browser_native_click', 'partial_input', 'Input partially sent', 'error'],
    ['browser_native_click', 'browser_error', 'Browser error', 'error'],
  ] as const) {
    it(`reports ${reason} once for ${tool} without private details or successful calls`, () => {
      const sdk = fakeSdk();
      startSentry(sdk, SETUP);
      reportMcpIssue({ ...call, tool, reason });
      reportMcpIssue({ ...call, tool, outcome: 'ok', reason: undefined });
      assert.equal(sdk.captured.length, 1);
      const dirty = { ...sdk.captured[0], extra: { dispatched: ['private'], tab_id: 'private' }, message: 'private' };
      const event = sdk.inits[0].beforeSend(dirty);
      assert.equal(event.message, `Local MCP · ${tool} · ${title}`);
      assert.deepEqual(event.fingerprint, ['local_mcp', 'tool', tool, reason]);
      assert.equal(event.level, level);
      assert.doesNotMatch(JSON.stringify(event), /private|dispatched|tab_id/);
    });
  }

  it('separates expected failures and refused calls from operational failures', () => {
    const sdk = fakeSdk();
    startSentry(sdk, SETUP);
    reportMcpIssue({ kind: 'initialize', outcome: 'error', duration_ms: 1 });
    reportMcpIssue({ ...call, tool: 'wait_for', reason: 'wait_expired' });
    reportMcpIssue({ ...call, tool: 'wait_for', reason: 'invalid_input' });
    reportMcpIssue({ ...call, outcome: 'refused', reason: 'control_refused' });
    reportMcpIssue({ ...call, outcome: 'timeout', reason: 'command_timeout' });
    reportMcpIssue({ ...call, outcome: 'ok', reason: undefined });
    assert.deepEqual(
      sdk.captured.map((e) => e.level),
      ['error', 'info', 'info', 'info', 'error'],
    );
    assert.equal(sdk.captured[0].tags.operation, 'initialize');
  });

  it('ignores disabled or governed reports and isolates SDK exceptions', () => {
    const sdk = fakeSdk();
    for (const setup of [
      { ...SETUP, dsn: '' },
      { ...SETUP, env: { OYA_GOVERNANCE: 'on' } },
    ]) {
      startSentry(sdk, setup);
      reportMcpIssue(call);
    }
    assert.equal(sdk.captured.length, 0);
    sdk.captureEvent = () => {
      throw Error('unavailable');
    };
    startSentry(sdk, SETUP);
    assert.doesNotThrow(() => reportMcpIssue(call));
  });
});
