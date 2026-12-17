/**
 * Persona storage: the personas table, in whichever storage driver is
 * configured. Personas are the durable half of an identity; losing them would
 * orphan the cookie jars keyed by them, so a personas.json left from before
 * storage drivers is taken in once, seeds and all, before the first read.
 */
import { getConnection, importLegacyFile, type Connection } from '../../platform/storage/index.ts';
import { openText, sealText } from '../../platform/secrets.ts';
import { shape, type Persona } from './model.ts';

/** Where personas are kept. */
export interface PersonaRepository {
  /** Every stored persona. An empty store is an empty list, not an error. */
  loadAll(): Promise<Persona[]>;
  /** Scoped read for workers that did not load this project’s newest profiles at startup. */
  owned?(owner: string, id?: string): Promise<Persona[]>;
  /** Read private guidance independently of cached public settings. */
  instructions(owner: string, id: string): Promise<string>;
  /** Apply a single owner-scoped edit without exposing guidance to autosave. */
  saveSettings(persona: Persona, patch: Partial<Persona>, instructions: string): Promise<boolean>;
  /** Upsert all of them. */
  saveAll(personas: Persona[]): Promise<void>;
  /** Remove these, which were deleted. Never inferred from what saveAll lacks: another replica may hold personas this one has not loaded. */
  remove(ids: string[]): Promise<void>;
}

/** Infinity does not survive JSON; storage writes an uncapped persona as null. */
const cap = (p: Persona) => (Number.isFinite(p.maxConcurrent) ? p.maxConcurrent : null);

/** A persona from a `personas` table row. */
const fromRow = (row: any) =>
  shape({
    ...row,
    maxConcurrent: row.max_concurrent,
    isDefault: row.is_default,
    createdAt: row.created_at,
    lastUsedAt: row.last_used_at,
  });

/** A `personas` table row for a persona. */
const toRow = (p: Persona) => ({
  id: p.id,
  owner: p.owner,
  name: p.name,
  seed: p.seed,
  prefs: p.prefs,
  proxy: p.proxy,
  device: p.device,
  ...usageRow(p),
});

/** The row's cap, default flag and timestamps. */
const usageRow = (p: Persona) => ({
  max_concurrent: cap(p),
  is_default: p.isDefault,
  created_at: p.createdAt,
  last_used_at: p.lastUsedAt,
  updated_at: new Date().toISOString(),
});

/** Bind every envelope to its profile so copying the column cannot transfer guidance. */
const instructionScope = (owner: string, id: string) => `persona-instructions:${owner}:${id}`;

/** Persist only fields the user actually changed alongside their guidance. */
function settingsRow({ owner, id }: Persona, patch: Partial<Persona>, text: string) {
  const { maxConcurrent, ...settings } = patch;
  return {
    ...settings,
    ...(maxConcurrent !== undefined && { max_concurrent: Number.isFinite(maxConcurrent) ? maxConcurrent : null }),
    agent_instructions: text ? sealText(instructionScope(owner, id), text) : null,
    updated_at: new Date().toISOString(),
  };
}

/** Personas in the `personas` table. */
export class PersonaTable implements PersonaRepository {
  /** The legacy personas.json, imported on the first read. */
  declare readonly legacyFile: string;
  /** Storage, by default the configured connection. */
  declare private readonly db: () => Connection;
  constructor(legacyFile: string, db: () => Connection = getConnection) {
    this.legacyFile = legacyFile;
    this.db = db;
  }

  async loadAll() {
    // Upsert without replacing: a persona already in storage wins over the stale file.
    await importLegacyFile(this.legacyFile, (personas) => this.db().upsert('personas', personas.map(shape).map(toRow)));
    return (await this.db().select('personas')).map(fromRow);
  }

  /** Fetch only the owner’s rows from shared storage, including changes made by another replica. */
  async owned(owner: string, id?: string) {
    return (await this.db().select('personas', id ? { owner, id } : { owner })).map(fromRow);
  }

  /** Fetch current guidance even when another server saved the edit. */
  async instructions(owner: string, id: string): Promise<string> {
    const [row] = await this.db().select('personas', { owner, id });
    const sealed = row?.agent_instructions;
    return sealed ? openText(instructionScope(owner, id), sealed) : '';
  }

  /** A missing row must never be recreated by a late edit. */
  async saveSettings(p: Persona, patch: Partial<Persona>, text: string) {
    const count = await this.db().update('personas', { owner: p.owner, id: p.id }, settingsRow(p, patch, text));
    return count === 1;
  }

  async saveAll(personas: Persona[]) {
    if (personas.length) await this.db().upsert('personas', personas.map(toRow), { update: true });
  }

  async remove(ids: string[]) {
    for (const id of ids) await this.db().delete('personas', { id });
  }
}
