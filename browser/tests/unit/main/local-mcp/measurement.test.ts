/** Terminal control and timeout outcomes take precedence over any command-specific metadata. */
import { it } from 'node:test';
import assert from 'node:assert/strict';
import { LocalActivity } from '../../../../src/main/local-mcp/activity.ts';
import { measure } from '../../../../src/main/local-mcp/measurement.ts';

for (const name of ['switch_tab', 'browser_native_click']) {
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
      done({ result }, mark, name === 'switch_tab' ? 'tab_not_found' : undefined);
      assert.deepEqual(
        finish.mock.calls.map((call) => call.arguments),
        [[mark, expected]],
      );
    });
  }
}
