/** Explicit source executes only in the unprivileged page world, never the preload realm. */
import type { ContextBridge } from 'electron';
import { BROWSER_DEBUG as C, EvalRejection } from '../shared/browser-debug.ts';
import { debugJsonReplacer, serializeDebugValue } from './debug-json.ts';

/** Preserve the local diagnostic even if the bridge fails to return a string. */
const RESULT_ERROR = 'The JSON result exceeded 64 KiB. The expression ran.';

/** Reject missing or oversized source before compilation or page execution. */
function expressionBody(expression: unknown): string {
  if (
    typeof expression !== 'string' ||
    !expression.trim() ||
    new TextEncoder().encode(expression).length > C.MAX_EXPRESSION
  )
    throw new EvalRejection('invalid_expression', 'Invalid JavaScript expression');
  return `return(\n${expression}\n);`;
}

/** Only a syntax failure parsing the caller's source establishes invalid input. */
function checkSyntax(body: string): void {
  try {
    new Function(body);
  } catch (error) {
    if (error instanceof SyntaxError) throw new EvalRejection('invalid_expression', error.message);
    throw error;
  }
}

/** Fence payload declarations and early returns inside their own function. */
function debugEvaluationFunction(expression: unknown): () => string {
  const body = expressionBody(expression);
  checkSyntax(body);
  return new Function(
    `return (${serializeDebugValue.toString()})((function(){${body}})(),${debugJsonReplacer.toString()});`,
  ) as () => string;
}
/**
 * Whatever the page world throws here is the caller's expression failing, not the browser. The category is fixed and
 * nothing is read from the thrown value but its message, which stays on this device.
 */
function runInPage(func: () => string, bridge: Pick<ContextBridge, 'executeInMainWorld'>): unknown {
  try {
    return bridge.executeInMainWorld({ func });
  } catch (why) {
    throw new EvalRejection('expression_failed', String((why as Error)?.message ?? why));
  }
}

/** Result size is checked in the isolated world before parsing or returning structured data. */
export function debugEvaluate(expression: unknown, bridge: Pick<ContextBridge, 'executeInMainWorld'>): unknown {
  const text: unknown = runInPage(debugEvaluationFunction(expression), bridge);
  if (typeof text !== 'string') throw Error(RESULT_ERROR);
  if (new TextEncoder().encode(text).length > C.MAX_JSON)
    throw new EvalRejection('json_result_too_large', RESULT_ERROR);
  return JSON.parse(text);
}
