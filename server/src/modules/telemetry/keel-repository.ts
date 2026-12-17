/**
 * Keel usage kept apart from Oya Browser installs. One row per install and
 * reported day makes repeated or concurrent deliveries idempotent.
 */
import { getKeelConnection, type Connection } from '../../platform/storage/index.ts';
import { KEEL_MISSING_DESKTOP_MEASUREMENT } from './constants.ts';
import type { KeelPing } from './keel-ping.ts';
import { recordKeelPresence, initializeKeelInstalls } from './keel-presence.ts';
import type { KeelDay, KeelReport } from './keel-batch.ts';

/** Keeps the first report for this install and usage day, including the initial empty day. */
export async function recordKeelPing(ping: KeelPing) {
  const { day, steps, ...identity } = ping;
  await recordKeelReport({ identity, reports: [{ day, steps, runtime_ms: null, project_ids: null }] });
}

/** Earlier receivers overwrite nulls without checking the source. keelTotals treats both gaps as unmeasured. */
function storedDay(report: KeelDay, missing: number | null) {
  const { runtime_ms, project_ids } = report;
  return { ...report, runtime_ms: runtime_ms ?? missing, project_ids: project_ids ?? missing };
}

/** Only the original sender type may fill a missing measurement on an existing daily report. */
async function storeDay(db: Connection, identity: KeelReport['identity'], report: KeelDay, now: string) {
  const missing = identity.report_source ? KEEL_MISSING_DESKTOP_MEASUREMENT : null;
  const key = { install_id: identity.install_id, day: report.day, report_source: identity.report_source ?? null };
  await db.upsert('keel_usage', [{ ...identity, ...storedDay(report, missing), received_at: now }]);
  for (const field of ['runtime_ms', 'project_ids']) {
    if (report[field] === null) continue;
    await db.update('keel_usage', { ...key, [field]: missing }, { [field]: report[field] });
  }
}

/** Acknowledgement follows every durable write; partial failure remains safe to retry. */
export async function recordKeelReport(report: KeelReport, now = new Date().toISOString(), db = getKeelConnection()) {
  await initializeKeelInstalls(db);
  await recordKeelPresence(report.identity, now, db);
  for (const day of report.reports) await storeDay(db, report.identity, day, now);
}
