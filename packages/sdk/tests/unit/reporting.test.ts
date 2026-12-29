/** Isolated Docker contexts must ship the exact SDK transports exercised here. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { reportingApi } from '../../src/reporting.ts';
import { usageReporter, validActivity } from '../../src/usage.ts';

test('independent app builds vendor the current reporting SDK', () => {
  const read = (name: string) => readFileSync(new URL('../../../../' + name, import.meta.url), 'utf8');
  for (const target of ['server/src/modules/reporting/usage.ts', 'browser/src/main/local-mcp/usage.ts'])
    assert.equal(read(target), read('packages/sdk/src/usage.ts'));
  assert.equal(read('ui/src/lib/reporting.ts'), read('packages/sdk/src/reporting.ts'));
});

test('the account client uses only the selected session transport', async () => {
  const api = reportingApi(async <T>(path: string, body?: object) => ({ path, body }) as T);
  assert.deepEqual(await api.register('CI', 'id'), { path: '/reporting/servers', body: { name: 'CI', id: 'id' } });
  assert.deepEqual(await api.suppress('id', 'support'), {
    path: '/admin/reporting/suppress',
    body: { id: 'id', reason: 'support' },
  });
});

test('usage never follows redirects or forwards a credential in the body', async () => {
  const client = usageReporter(async (url, init) => {
    assert.equal(url, 'https://oyabrowser.com/api/telemetry/registered-server');
    assert.equal(init?.redirect, 'error');
    assert.equal(init?.credentials, 'omit');
    assert.equal(init?.body, JSON.stringify({ version: '1', browsers: 2 }));
    return Response.json({ stopped: false });
  });
  assert.deepEqual(await client.server('test', '1', 2, new AbortController().signal), { stopped: false });
});

test('local activity rejects non-allowlisted fields and tool names before transport', async () => {
  const id = '00000000-0000-4000-8000-000000000000';
  const action = { kind: 'tool' as const, tool: 'type', duration_ms: 0, outcome: 'ok' as const };
  const report = { id, version: '1.0.374', platform: 'darwin', events: [action] };
  const signal = new AbortController().signal;
  let seen = 0;
  const api = usageReporter(async (url, init) => {
    seen++;
    assert.equal(url, 'https://oyabrowser.com/api/telemetry/local-mcp-activity');
    assert.equal(init?.redirect, 'error');
    assert.equal(init?.credentials, 'omit');
    assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer test');
    assert.deepEqual(JSON.parse(String(init?.body)), report);
    return Response.json({ stopped: false });
  });
  await api.activity(report, signal, 'test');
  for (const event of [
    { ...action, tool: 'not-a-tool' },
    { ...action, arguments: {} },
    { ...action, duration_ms: -1 },
    { ...action, duration_ms: 0.5 },
    { ...action, outcome: 'private' },
  ]) {
    await assert.rejects(api.activity({ ...report, events: [event as typeof action] }, signal));
  }
  await assert.rejects(api.activity({ ...report, events: Array(25).fill(action) }, signal));
  assert.equal(seen, 1);
});

test('only consistent fixed reasons are accepted beside a legacy tool result', () => {
  const base = { id: '00000000-0000-4000-8000-000000000000', version: '1.0.385', platform: 'darwin' };
  const event = { kind: 'tool', tool: 'wait_for', duration_ms: 0, outcome: 'error' } as const;
  const valid = (fields: object) => validActivity({ ...base, events: [event, { ...event, ...fields }] });
  for (const reason of ['wait_expired', 'invalid_input', 'unknown', 'browser_error']) assert.ok(valid({ reason }));
  for (const [tool, reasons] of [
    ['screenshot', ['viewport_mismatch', 'browser_not_ready', 'tab_unavailable', 'empty_capture', 'capture_timeout']],
    ['browser_eval', ['invalid_expression', 'json_result_too_large', 'expression_failed']],
    ['navigate', ['load_failed']],
    ['list_tabs', ['browser_not_ready']],
    ['open_tab', ['browser_not_ready', 'address_rejected', 'tab_protection_failed']],
    ['switch_tab', ['tab_not_found', 'tab_access_refused']],
    ['read_console', ['browser_not_ready', 'tab_unavailable']],
    ['read_network', ['browser_not_ready', 'tab_unavailable']],
    ['browser_native_click', ['native_input_unavailable', 'partial_input']],
  ] as const) {
    for (const reason of reasons) {
      assert.ok(valid({ tool, reason }));
      assert.equal(valid({ reason }), false);
      for (const outcome of ['refused', 'timeout', 'ok']) assert.equal(valid({ tool, reason, outcome }), false);
    }
  }
  assert.ok(valid({ outcome: 'timeout', reason: 'command_timeout' }));
  assert.ok(valid({ outcome: 'refused', reason: 'control_refused' }));
  assert.ok(valid({ outcome: 'refused', reason: 'password_lock' }));
  for (const fields of [
    { reason: 'raw secret' },
    { tool: 'screenshot', reason: 'tab_not_found' },
    { tool: 'screenshot', reason: 'tab_access_refused' },
    { tool: 'screenshot', reason: 'empty_capture', screenshot: 'private' },
    { tool: 'screenshot', reason: 'capture_timeout', outcome: 'timeout' },
    { tool: 'switch_tab', reason: 'tab_unavailable' },
    { tool: 'click', reason: 'tab_unavailable' },
    { tool: 'list_tabs', reason: 'tab_unavailable' },
    { tool: 'read_console', reason: 'tab_not_found' },
    { tool: 'list_tabs', reason: 'address_rejected' },
    { tool: 'list_tabs', reason: 'tab_protection_failed' },
    { tool: 'switch_tab', reason: 'browser_not_ready' },
    { reason: 'wait_expired', tool: 'click' },
    { reason: 'command_timeout' },
    { reason: 'control_refused' },
    { reason: 'password_lock' },
    { reason: 'password_lock', outcome: 'timeout' },
    { tool: 'click', reason: 'load_failed' },
    { tool: 'navigate', reason: 'expression_failed' },
    { reason: 'unknown', outcome: 'ok' },
    { reason: 'unknown', kind: 'initialize' },
    { reason: 'unknown', extra: 'secret' },
  ]) {
    assert.equal(valid(fields), false);
  }
});
