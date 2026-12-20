/** The local MCP port's shared HTTP pieces: the shape of an answer, and reading a bounded request body. */
import type { IncomingMessage } from 'node:http';

/** A finished HTTP answer. */
export interface Reply {
  /** Its status. */
  status: number;
  /** Its JSON body, if any. */
  body?: object;
  /** Its plain-text body, for a page a person reads in a browser tab. */
  text?: string;
  /** Extra headers. */
  headers?: Record<string, string>;
  /** Only a successful initialize response counts. */
  initialized?: boolean;
}

/** The body as text, or null past `limit` bytes, so no caller on this machine can fill memory. */
export async function readBody(req: IncomingMessage, limit: number): Promise<string | null> {
  let size = 0;
  const parts: Buffer[] = [];
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > limit) return null;
    parts.push(chunk);
  }
  return Buffer.concat(parts).toString('utf8');
}
