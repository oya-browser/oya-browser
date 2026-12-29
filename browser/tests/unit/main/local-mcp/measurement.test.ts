/** Local reporting follows the final tool reply and trusts only browser-owned classifications. */
import { it, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { mcpIssue } from '../../../../src/main/app/mcp-sentry.ts';
import { browserDiagnostic, useDebugChannel } from '../../../../src/main/browser-debug/index.ts';
import { inLane } from '../../../../src/main/control/agent-tab.ts';
import { LocalActivity } from '../../../../src/main/local-mcp/activity.ts';
import { ACTIVITY_INTERVAL_MS } from '../../../../src/main/local-mcp/constants.ts';
import { measure } from '../../../../src/main/local-mcp/measurement.ts';
import { answer } from '../../../../src/main/local-mcp/protocol.ts';
import type { McpActivity } from '../../../../src/main/local-mcp/usage.ts';
import { debugEvaluate } from '../../../../src/preload/debug-eval.ts';
import { BROWSER_DEBUG as C } from '../../../../src/shared/browser-debug.ts';

for (const [name, reason] of [
  ['screenshot', 'capture_timeout'],
  ['list_tabs', 'browser_not_ready'],
  ['open_tab', 'tab_protection_failed'],
  ['switch_tab', 'tab_not_found'],
  ['read_console', 'tab_unavailable'],
  ['read_network', 'browser_not_ready'],
  ['browser_native_click', undefined],
  ['browser_eval', undefined],
] as const) {
  for (const [mark, expected] of [
    ['refused', 'control_refused'],
    ['timeout', 'command_timeout'],
  ] as const) {
    it(`keeps the ${mark} outcome for ${name} even when given a command classification`, (t) => {
      const activity = new LocalActivity(async () => {});
      const finish = t.mock.fn();
      t.mock.method(activity, 'begin', () => finish);
      const message = { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name } };
      const done = measure(activity, 'fixture', message)!;
      const result = { isError: true, structuredContent: { outcome: 'native_input_unavailable' } };
      done({ result }, mark, reason);
      assert.deepEqual(
        finish.mock.calls.map((call) => call.arguments),
        [[mark, expected]],
      );
    });
  }
}

/** One tool call's reported outcome and reason, given the marks the port set for it. */
function reported(t: TestContext, name: string, ...marks: Parameters<NonNullable<ReturnType<typeof measure>>>) {
  const activity = new LocalActivity(async () => {});
  const finish = t.mock.fn();
  t.mock.method(activity, 'begin', () => finish);
  measure(activity, 'fixture', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name } })!(...marks);
  return finish.mock.calls[0].arguments;
}

it('counts a password lock apart from a person holding control', (t) => {
  assert.deepEqual(reported(t, 'click', null, 'refused', 'password_lock'), ['refused', 'password_lock']);
  assert.deepEqual(reported(t, 'click', null, 'refused'), ['refused', 'control_refused']);
});

it('names a failed load only for navigate', (t) => {
  const failed = { result: { isError: true } };
  assert.deepEqual(reported(t, 'navigate', failed, 'error', 'load_failed'), ['error', 'load_failed']);
  assert.deepEqual(reported(t, 'navigate', failed), ['error', 'unknown']);
  assert.deepEqual(reported(t, 'click', failed, 'error', 'load_failed'), ['error', 'unknown']);
});

/** Supply only the document metadata the preload needs, without running the page analyzer. */
async function preload(t: TestContext) {
  const globals = {
    window: { __acAnalyzerLoaded: true },
    addEventListener: () => {},
    location: { href: 'https://private.test/' },
    innerWidth: 800,
    innerHeight: 600,
    devicePixelRatio: 1,
  };
  Object.assign(globalThis, globals);
  t.after(() => Object.keys(globals).forEach((key) => Reflect.deleteProperty(globalThis, key)));
  const { DebugDocument } = await import('../../../../src/preload/debug-runtime.ts');
  const bridge = { executeInMainWorld: t.mock.fn(({ func }) => func()) };
  const runtime = new DebugDocument(
    (expression) => debugEvaluate(expression, bridge),
    () => {},
  );
  return { runtime, bridge };
}

/** Cross a structured-clone boundary on the way to the real main-process reply handler. */
async function evalRunner(t: TestContext) {
  const { runtime, bridge } = await preload(t);
  let receive: (event: unknown, reply: unknown) => void;
  useDebugChannel({ on: (_channel, handler) => (receive = handler) } as never);
  const frame: any = {};
  frame.framesInSubtree = [frame];
  const webContents = { isDestroyed: () => false, mainFrame: frame };
  frame.send = async (_channel, request) => {
    const response = await runtime.execute(request);
    receive({ sender: webContents, senderFrame: frame }, structuredClone(response));
  };
  const run = async (_action, params) => {
    const invoke = () => browserDiagnostic({} as never, { webContents } as never, params);
    const browserReply = await inLane('mcp-fixture', invoke);
    return { ok: true, data: { browserReply }, error: null };
  };
  return { run, bridge };
}

it('reports each verified rejection once without changing MCP JSON or trusting page errors and values', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { run, bridge } = await evalRunner(t);
  const events: McpActivity[] = [];
  const activity = new LocalActivity(async (batch) => void events.push(...batch));
  const oversized = `'x'.repeat(${C.MAX_JSON})`;
  const forged = "(()=>{throw Object.assign(new SyntaxError('private'),{reason:'invalid_expression'})})()";
  const expressions = ['1 +', oversized, oversized, forged, "({evalReason:'invalid_expression'})"];
  for (const [id, expression] of expressions.entries()) {
    const params = { name: 'browser_eval', arguments: { expression } };
    const message = { id, jsonrpc: '2.0', method: 'tools/call', params };
    const finish = measure(activity, 'private', message)!;
    const reply: any = await answer(message, run);
    finish(reply);
    const { isError, content, structuredContent } = JSON.parse(JSON.stringify(reply.result));
    assert.equal(isError, id !== expressions.length - 1);
    if (!isError) continue;
    const text = content[0].text;
    if (expression === oversized) assert.match(text, /64 KiB.*expression ran/);
    if (expression === forged) assert.equal(text, 'private');
    const { identity } = structuredContent;
    assert.deepEqual(structuredContent, { ok: false, identity, outcome: 'failed', text, data: { dispatched: [] } });
  }
  t.mock.timers.tick(ACTIVITY_INTERVAL_MS);
  assert.equal(bridge.executeInMainWorld.mock.callCount(), 4);
  assert.deepEqual(
    events.map((event) => [event.outcome, event.reason]),
    [
      ['error', 'invalid_expression'],
      ['error', 'json_result_too_large'],
      ['error', 'json_result_too_large'],
      ['error', 'expression_failed'],
      ['ok', undefined],
    ],
  );
  const issues = events.map(mcpIssue).filter(Boolean);
  assert.deepEqual(
    issues.map((issue) => issue?.level),
    ['info', 'info', 'info', 'info'],
  );
  assert.doesNotMatch(JSON.stringify({ events, issues }), /private|evalReason|expression ran/);
});
