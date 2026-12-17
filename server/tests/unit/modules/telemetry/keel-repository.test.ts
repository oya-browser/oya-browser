/** Exercises immutable daily values, enrichment, retry and mutable presence on real scratch storage. */
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FileConnection } from '../../../../src/platform/storage/file.ts';
import { SqliteConnection } from '../../../../src/platform/storage/sqlite.ts';
import { ownDataDir } from '../../support/data-dir.ts';

ownDataDir('oya-keel-report-store-');
const { getConnection } = await import('../../../../src/platform/storage/index.ts');
const { recordKeelReport } = await import('../../../../src/modules/telemetry/keel-repository.ts');
const { keelOverview } = await import('../../../../src/modules/admin/service.ts');
const identity = {
  install_id: '6ed27761-8487-470f-b5ae-81d1886af2b4',
  version: '0.4.47',
  os: 'macos',
  license_id: 'lic-1',
};
const day = { day: '2026-11-01', steps: 10, runtime_ms: null, project_ids: null };

describe('Keel persistence', () => {
  beforeEach(async () => {
    await getConnection().delete('keel_usage', {});
    await getConnection().delete('keel_installs', {});
    await getConnection().delete('keel_install_sources', {});
  });

  it('fills each first measurement once without rewriting legacy steps or original receipt', async () => {
    const received = '2026-11-02T01:00:00.000Z';
    await recordKeelReport({ identity, reports: [day] }, received);
    await recordKeelReport(
      { identity, reports: [{ ...day, steps: 999, runtime_ms: 1000 }] },
      '2026-11-03T01:00:00.000Z',
    );
    await recordKeelReport({ identity, reports: [{ ...day, runtime_ms: 2000, project_ids: ['a'.repeat(64)] }] });
    const [row] = await getConnection().select('keel_usage');
    assert.equal(row.steps, 10);
    assert.equal(row.received_at, received);
    assert.equal(row.runtime_ms, 1000);
    assert.deepEqual(row.project_ids, ['a'.repeat(64)]);
  });

  for (const desktopFirst of [true, false]) {
    it(`only the source that first reported a day can fill missing measurements (desktop first: ${desktopFirst})`, async () => {
      const desktop = { ...identity, license_id: null, report_source: 'desktop-opt-in' };
      const [first, other] = desktopFirst ? [desktop, identity] : [identity, desktop];
      const measured = { ...day, steps: 999, runtime_ms: 1000, project_ids: ['a'.repeat(64)] };
      await recordKeelReport({ identity: first, reports: [day] });
      const retry = { identity: other, reports: [measured] };
      await Promise.all([recordKeelReport(retry), recordKeelReport(retry)]);
      const view = await keelOverview(Date.parse('2026-11-02T01:00:00.000Z'));
      const cohort = desktopFirst ? view.desktop : view.legacy;
      assert.equal(cohort.usage.reports, 1);
      assert.equal(cohort.usage.runtime_ms, null);
      assert.equal(cohort.usage.projects, null);
      await recordKeelReport({ identity: first, reports: [{ ...measured, project_ids: null }] });
      const [partial] = await getConnection().select('keel_usage');
      assert.equal(partial.runtime_ms, measured.runtime_ms);
      await recordKeelReport({ identity: first, reports: [measured] });
      const rows = await getConnection().select('keel_usage');
      assert.equal(rows.length, 1);
      assert.equal(rows[0].steps, day.steps);
      assert.equal(rows[0].runtime_ms, measured.runtime_ms);
      assert.deepEqual(rows[0].project_ids, measured.project_ids);
    });
  }

  for (const kind of ['file', 'sqlite']) {
    it(`keeps missing desktop measurements safe from a rolled-back ${kind} receiver`, async () => {
      const directory = mkdtempSync(join(tmpdir(), 'oya-keel-retries-'));
      const open = () =>
        kind === 'file' ? new FileConnection(directory) : new SqliteConnection(join(directory, 'storage.sqlite'));
      let db = open();
      try {
        const desktop = { ...identity, license_id: null, report_source: 'desktop-opt-in' };
        const key = { install_id: desktop.install_id, day: day.day };
        const first = '2026-11-02T01:00:00.000Z';
        await recordKeelReport({ identity: desktop, reports: [day] }, first, db);
        await db.close();
        db = open();
        // Older binaries check only for null. They cannot write either missing measurement.
        assert.equal(await db.update('keel_usage', { ...key, runtime_ms: null }, { runtime_ms: 2345 }), 0);
        assert.equal(
          await db.update('keel_usage', { ...key, project_ids: null }, { project_ids: ['a'.repeat(64)] }),
          0,
        );
        const reports = [{ ...day, runtime_ms: 12000, project_ids: [] }];
        await recordKeelReport({ identity: desktop, reports }, '2026-11-03T01:00:00.000Z', db);
        const [row] = await db.select('keel_usage');
        assert.equal(row.received_at, first);
        assert.equal(row.runtime_ms, 12000);
        assert.deepEqual(row.project_ids, []);
      } finally {
        await db.close();
        rmSync(directory, { recursive: true, force: true });
      }
    });
  }

  it('refreshes duplicate presence and replaces a current license with an explicit null', async () => {
    await recordKeelReport({ identity, reports: [day] }, '2026-11-02T01:00:00.000Z');
    await recordKeelReport({ identity: { ...identity, license_id: null }, reports: [day] }, '2026-11-03T01:00:00.000Z');
    const [seen] = await getConnection().select('keel_installs');
    assert.equal(seen.license_id, null);
    assert.equal(seen.first_seen, '2026-11-02T01:00:00.000Z');
    assert.equal(seen.last_seen, '2026-11-03T01:00:00.000Z');
    assert.equal((await getConnection().select('keel_usage')).length, 1);
  });

  it('does not regress current metadata when an older receipt finishes later', async () => {
    await recordKeelReport({ identity, reports: [] }, '2026-11-03T01:00:00.000Z');
    await recordKeelReport({ identity: { ...identity, license_id: 'old' }, reports: [] }, '2026-11-01T01:00:00.000Z');
    const [seen] = await getConnection().select('keel_installs');
    assert.equal(seen.license_id, 'lic-1');
    assert.equal(seen.first_seen, '2026-11-01T01:00:00.000Z');
    assert.equal(seen.last_seen, '2026-11-03T01:00:00.000Z');
  });

  it('deduplicates concurrent replay without adding counters', async () => {
    const report = { identity, reports: [{ ...day, runtime_ms: 1000, project_ids: [] }] };
    await Promise.all([recordKeelReport(report), recordKeelReport(report)]);
    const rows = await getConnection().select('keel_usage');
    assert.equal(rows.length, 1);
    assert.equal(rows[0].runtime_ms, 1000);
    assert.equal(rows[0].steps, 10);
  });
});
