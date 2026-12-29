/** Local MCP issues are counts of handled results. Never turn their text or payloads into Sentry exceptions. */
import type { ErrorEvent } from '@sentry/electron/main';
import { activityTool, type McpActivity, type ToolReason } from '../local-mcp/index.ts';

/** Fixed labels keep both the issue title and fingerprint independent of the page. */
const LABELS: Record<ToolReason | 'refused', string> = {
  wait_expired: 'Wait expired',
  invalid_input: 'Invalid input',
  invalid_expression: 'Invalid expression',
  json_result_too_large: 'JSON result too large',
  control_refused: 'Control refused',
  password_lock: 'Password lock',
  expression_failed: 'Expression failed',
  load_failed: 'Page failed to load',
  refused: 'Refused',
  command_timeout: 'Command timeout',
  viewport_mismatch: 'Viewport exceeds capture area',
  tab_unavailable: 'Target tab unavailable',
  empty_capture: 'Native capture returned no pixels',
  capture_timeout: 'Native capture timeout',
  browser_not_ready: 'Browser not ready',
  address_rejected: 'Address rejected',
  tab_protection_failed: 'Tab protection failed',
  tab_not_found: 'Tab not found',
  tab_access_refused: 'Tab access refused',
  native_input_unavailable: 'Native input unavailable',
  partial_input: 'Input partially sent',
  browser_error: 'Browser error',
  unknown: 'Unknown cause',
};

/** Expected negative responses stay visible without being labelled as operational errors. */
const EXPECTED = new Set([
  'viewport_mismatch',
  'tab_unavailable',
  'browser_not_ready',
  'address_rejected',
  'tab_not_found',
  'tab_access_refused',
  'native_input_unavailable',
  'wait_expired',
  'invalid_input',
  'invalid_expression',
  'json_result_too_large',
  'control_refused',
  'password_lock',
  'expression_failed',
  'load_failed',
  'refused',
]);

/** Only this event family can skip consecutive-duplicate suppression. */
export const isMcpIssue = (event: Pick<ErrorEvent, 'tags'>) => event.tags?.area === 'local_mcp';

/** Generate a closed set of titles and tags even when SDK context has been enriched. */
function issue(operation: string, tool: unknown, reason: string): Omit<ErrorEvent, 'type'> {
  const name = operation === 'initialize' ? 'Initialization' : activityTool(tool);
  const key = Object.hasOwn(LABELS, reason) ? (reason as keyof typeof LABELS) : 'unknown';
  return {
    message: 'Local MCP · ' + name + ' · ' + LABELS[key],
    fingerprint: ['local_mcp', operation, name, key],
    level: EXPECTED.has(key) ? 'info' : 'error',
    tags: { area: 'local_mcp', operation, tool: name, reason: key },
  };
}

/** One fresh event for each unsuccessful operation, even for repeated identical results. */
export function mcpIssue(event: McpActivity) {
  if (event.kind === 'close' || event.outcome === 'ok') return;
  const reason = event.outcome === 'refused' ? 'refused' : 'unknown';
  return issue(event.kind, event.tool, event.reason ?? reason);
}

/** Retain the transport ID and time, but no scope, user, device, attachment metadata or breadcrumbs. */
export function cleanMcpIssue(event: ErrorEvent, release: string): ErrorEvent {
  const operation = event.tags?.operation === 'initialize' ? 'initialize' : 'tool';
  const clean = issue(operation, event.tags?.tool, String(event.tags?.reason));
  const { event_id, timestamp } = event;
  return { type: undefined, ...clean, release, environment: 'desktop', event_id, timestamp };
}
