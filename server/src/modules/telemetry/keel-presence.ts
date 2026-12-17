/** Initializes and refreshes Keel presence without turning duplicate daily reports into new usage. */
import { getKeelConnection, type Connection, type Row } from '../../platform/storage/index.ts';
import type { KeelReport } from './keel-batch.ts';

/** Keep both histories even when the same installation changes senders without reporting a usage day. */
export async function recordKeelPresence(identity: KeelReport['identity'], now: string, db = getKeelConnection()) {
  const { install_id, report_source = null, ...metadata } = identity;
  const source = report_source ?? 'legacy';
  await receipt(db, 'keel_install_sources', { install_id, source }, metadata, now);
  await receipt(db, 'keel_installs', { install_id }, { ...metadata, report_source }, now);
}

/** A late write may extend history, but only a current receipt can replace metadata or remove a license. */
async function receipt(db: Connection, table: string, key: Row, metadata: Row, now: string) {
  await db.upsert(table, [{ ...key, ...metadata, first_seen: now, last_seen: now }]);
  await db.update(table, { ...key, last_seen: { lte: now } }, { ...metadata, last_seen: now });
  await db.update(table, { ...key, first_seen: { gte: now } }, { first_seen: now });
}

/** Use original receipts when an older local database has only daily snapshots. */
function historicalInstall(rows: Row[]): Row {
  rows.sort((a, b) => String(a.received_at).localeCompare(String(b.received_at)) || a.day.localeCompare(b.day));
  const { install_id, version, os, license_id, report_source = null, received_at: last_seen } = rows.at(-1)!;
  const first_seen = rows[0].received_at;
  return { install_id, version, os, license_id, report_source, first_seen, last_seen };
}

/** Skip already migrated installations, especially for the file driver which rewrites the whole table. */
async function missingInstalls(db: Connection, known: Row[]) {
  const seen = new Set(known.map((row) => row.install_id));
  const grouped = new Map<string, Row[]>();
  for (const row of await db.select('keel_usage')) {
    if (seen.has(row.install_id)) continue;
    if (!grouped.has(row.install_id)) grouped.set(row.install_id, []);
    grouped.get(row.install_id)!.push(row);
  }
  return Array.from(grouped.values(), historicalInstall);
}

/** Index receipts by installation so opening an older store takes one pass through each table. */
function receipts(rows: Row[], source: string) {
  return new Map(rows.filter((row) => row.source === source).map((row) => [row.install_id, row]));
}

/** An old receiver cannot clear the desktop marker. New receivers always save their source first. */
function legacyReceipt(row: Row, desktop?: Row) {
  const { report_source, ...metadata } = row;
  if (report_source == null) return { ...metadata, source: 'legacy' };
  if (desktop && desktop.last_seen < row.last_seen) return { ...metadata, source: 'legacy', first_seen: row.last_seen };
}

/** A rollback may leave newer legacy metadata in the combined record, including an explicit null. */
function* pendingLegacy(rows: Row[], installs: Row[]) {
  const legacy = receipts(rows, 'legacy');
  const desktop = receipts(rows, 'desktop-opt-in');
  for (const row of installs) {
    const next = legacyReceipt(row, desktop.get(row.install_id));
    const previous = legacy.get(row.install_id);
    if (next && (!previous || previous.last_seen < row.last_seen)) yield { next, previous };
  }
}

/** Batch inserts to avoid rewriting the entire file for each historical installation. */
async function seedLegacy(db: Connection, installs: Row[]) {
  const rows = await db.select('keel_install_sources');
  const missing: Row[] = [];
  for (const { next, previous } of pendingLegacy(rows, installs)) {
    if (previous) await replaceLegacy(db, next, previous);
    else missing.push(next);
  }
  if (missing.length) await db.upsert('keel_install_sources', missing);
}

/** Guard the previous receipt against concurrent changes since the initial read. */
async function replaceLegacy(db: Connection, next: Row, previous: Row) {
  const { install_id, source, first_seen: _, ...metadata } = next;
  await db.update('keel_install_sources', { install_id, source, last_seen: previous.last_seen }, metadata);
}

/** Postgres backfills in its additive migration; local drivers perform the equivalent idempotent insert. */
export async function initializeKeelInstalls(db = getKeelConnection()) {
  if (db.kind === 'postgres') return;
  const installs = await db.select('keel_installs');
  const missing = await missingInstalls(db, installs);
  if (missing.length) await db.upsert('keel_installs', missing);
  await seedLegacy(db, installs.concat(missing));
}
