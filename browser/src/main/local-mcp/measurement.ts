/** Extract fixed metadata only from authenticated requests. Never retain a JSON-RPC body in the reporter. */
import type { LocalResult } from '../connection/commands.ts';
import type { LocalActivity } from './activity.ts';
import { activityTool, type McpActivity } from './usage.ts';

/** Narrow the protocol to the only fields used for timing. */
interface Request {
  /** Only valid protocol requests qualify. */ jsonrpc?: unknown;
  /** A notification has no request ID. */ id?: unknown;
  /** Initialization or tool invocation. */ method?: unknown;
  /** Only the registered tool name may be used. */ params?: { /** Name before validation. */ name?: unknown };
}

/** The result shape exposes no reply text or data. */
interface Reply {
  /** Only the protocol error flag matters. */ result?: { /** Tool failure. */ isError?: boolean };
}

/** Fixed classification of a completed negative wait result. */
type Wait = LocalResult['waitReason'];

/** Only diagnostic replies can carry structured content. Never inspect its text or page data. */
function reasonFor(tool: string, outcome: McpActivity['outcome'], reply: Reply | null, wait?: Wait) {
  if (outcome === 'timeout') return 'command_timeout';
  if (outcome === 'refused') return tool === 'unknown' ? undefined : 'control_refused';
  if (outcome !== 'error') return;
  if (tool === 'wait_for' && wait) return wait;
  if (reply?.result && Object.hasOwn(reply.result, 'structuredContent')) return 'browser_error';
  return 'unknown';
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
  return (reply: Reply | null, mark?: McpActivity['outcome'], wait?: LocalResult['waitReason']) => {
    const outcome = tool === 'unknown' ? 'refused' : (mark ?? status(reply));
    finish(outcome, tool ? reasonFor(tool, outcome, reply, wait) : undefined);
  };
}

/** No result is a thrown failure. Successful diagnostics can still return a tool error. */
const status = (reply: Reply | null) => (!reply?.result || reply.result.isError ? 'error' : 'ok');
