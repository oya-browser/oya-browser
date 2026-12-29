/** Extract fixed metadata only from authenticated requests. Never retain a JSON-RPC body in the reporter. */
import type { LocalResult } from '../connection/commands.ts';
import { evalFailureReason } from '../browser-debug/index.ts';
import type { LocalActivity } from './activity.ts';
import { activityTool, type McpActivity, validCaptureFailure, validTabFailure } from './usage.ts';

/** Narrow the protocol to the only fields used for timing. */
interface Request {
  /** Only valid protocol requests qualify. */ jsonrpc?: unknown;
  /** A notification has no request ID. */ id?: unknown;
  /** Initialization or tool invocation. */ method?: unknown;
  /** Only the registered tool name may be used. */ params?: { /** Name before validation. */ name?: unknown };
}

/** The result shape exposes no reply text or data. */
interface Reply {
  /** Only the protocol error flag and fixed diagnostic categories are read. */
  result?: {
    /** Tool failure. */ isError?: boolean;
    /** Only the browser diagnostic adapter can set this envelope. */
    structuredContent?: { /** Top-level native result, never the nested page data. */ outcome?: unknown };
  };
}

/** Only classifications from the native command runner are accepted. */
export type LocalReason =
  | LocalResult['waitReason']
  | LocalResult['captureReason']
  | LocalResult['tabReason']
  | LocalResult['loadReason']
  | 'password_lock';

/** Partial input can have side effects. An absent or unrecognized diagnostic remains an error. */
function nativeClickFailure(reply: Reply | null) {
  const outcome = reply?.result?.structuredContent?.outcome;
  return outcome === 'native_input_unavailable' || outcome === 'partial_input' ? outcome : 'browser_error';
}

/** A password lock is counted apart from a person's hold: switching modes clears only the second. */
function refusalReason(tool: string, reason?: LocalReason) {
  if (tool === 'unknown') return;
  return reason === 'password_lock' ? reason : 'control_refused';
}

/** Only diagnostic replies can carry structured content. Never inspect its text or page data. */
function reasonFor(tool: string, outcome: McpActivity['outcome'], reply: Reply | null, reason?: LocalReason) {
  if (outcome === 'timeout') return 'command_timeout';
  if (outcome === 'refused') return refusalReason(tool, reason);
  if (outcome !== 'error') return;
  return failureReason(tool, reply, reason);
}

/** A wait's or a navigation's own category counts only when that tool is the one that failed. */
function ownReason(tool: string, reason?: LocalReason): boolean {
  if (tool === 'wait_for') return reason === 'invalid_input' || reason === 'wait_expired';
  return tool === 'navigate' && reason === 'load_failed';
}

/** Accept only the fixed categories that the failing operation can produce. */
function failureReason(tool: string, reply: Reply | null, reason?: LocalReason) {
  if (tool === 'browser_native_click') return nativeClickFailure(reply);
  if (tool === 'list_tabs' || tool === 'open_tab' || tool === 'switch_tab')
    return reason && validTabFailure(tool, reason) ? reason : 'browser_error';
  if (tool === 'screenshot') return validCaptureFailure(reason) ? reason : 'browser_error';
  if (ownReason(tool, reason)) return reason;
  if (reply?.result && Object.hasOwn(reply.result, 'structuredContent'))
    return tool === 'browser_eval' ? evalFailureReason(reply.result.structuredContent) : 'browser_error';
  return reason && validTabFailure(tool, reason) ? reason : 'unknown';
}

/** Reduce the protocol response to a single category, including refusals before dispatch. */
export function measure(activity: LocalActivity | undefined, session: string, message: unknown) {
  const req = message as Request;
  if (!activity || req?.jsonrpc !== '2.0' || (typeof req.id !== 'number' && typeof req.id !== 'string')) return;
  return begin(activity, session, req);
}

/** Only authenticated operations with replies produce observations. */
function begin(activity: LocalActivity, session: string, req: Request) {
  if (req.method !== 'initialize' && req.method !== 'tools/call') return;
  const tool = req.method === 'tools/call' ? activityTool(req.params?.name) : undefined;
  const finish = activity.begin(session, tool);
  return (reply: Reply | null, mark?: McpActivity['outcome'], reason?: LocalReason) => {
    const outcome = tool === 'unknown' ? 'refused' : (mark ?? status(reply));
    finish(outcome, tool ? reasonFor(tool, outcome, reply, reason) : undefined);
  };
}

/** No result is a thrown failure. Successful diagnostics can still return a tool error. */
const status = (reply: Reply | null) => (!reply?.result || reply.result.isError ? 'error' : 'ok');
