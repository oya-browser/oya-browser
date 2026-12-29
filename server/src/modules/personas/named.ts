/**
 * Profiles asked for by name (`POST /personas/use`): what a name may be, the id
 * a named profile gets, and which stored profile a name means. A named
 * profile's id is derived from its owner and name, so two servers asked for the
 * same new name at once build the same device, never two.
 */
import { createHash } from 'crypto';
import { HttpError } from '../../platform/errors.ts';
import { Status } from '../../platform/http-status.ts';
import { MAX_NAME_CHARS, NAMED_ID_HEX_CHARS } from './constants.ts';
import type { Persona } from './model.ts';

/** Names `start({ persona })` already gives a meaning; a profile called either could never be asked for. */
const RESERVED = ['default', 'auto'];

/** A refusal with its status and a code a client can branch on. */
const refuse = (status: number, code: string, message: string) => new HttpError(status, message, { code });

/** A 400 for a name that cannot be used. */
const invalid = (message: string) => refuse(Status.BAD_REQUEST, 'invalid_request', message);

/**
 * The name as it is matched and stored: trimmed, or a 400. A longer name is
 * refused, never cut: a cut name would not match next time and every run would
 * make a new device.
 */
export function profileName(name: unknown): string {
  const trimmed = typeof name === 'string' ? name.trim() : '';
  if (!trimmed || trimmed.length > MAX_NAME_CHARS) throw invalid(`Profile names are 1-${MAX_NAME_CHARS} characters`);
  if (RESERVED.includes(trimmed.toLowerCase())) throw invalid('The profile names default and auto are reserved');
  return trimmed;
}

/** The stable id of an owner's profile with this name, long enough that no one can search for a name that lands on another's id. */
export const namedId = (owner: string, name: string) =>
  'n-' + createHash('sha256').update(`${owner}:${name}`).digest('hex').slice(0, NAMED_ID_HEX_CHARS);

/** Whether a profile carries this name, compared exactly after trimming. */
const isNamed = (p: Persona, name: string) => String(p.name ?? '').trim() === name;

/**
 * The one profile with this name, or none. Two is a 409 naming every id:
 * picking one would seal a password to a device the caller did not mean.
 */
export function onlyNamed(rows: Persona[], name: string): Persona | undefined {
  const matches = rows.filter((p) => isNamed(p, name));
  if (matches.length <= 1) return matches[0];
  const ids = matches.map((p) => p.id).join(', ');
  const message = `More than one profile is named ${name}: ${ids}. Rename one, or pass its id instead`;
  throw refuse(Status.CONFLICT, 'profile_name_conflict', message);
}
