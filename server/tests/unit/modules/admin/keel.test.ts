/** Pins staff Keel totals, UTC windows, historical presence and honest coverage through its public service. */
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ownDataDir } from '../../support/data-dir.ts';

ownDataDir('oya-admin-keel-');
const { getConnection } = await import('../../../../src/platform/storage/index.ts');
const { keelOverview } = await import('../../../../src/modules/admin/service.ts');
const { recordKeelReport } = await import('../../../../src/modules/telemetry/keel-repository.ts');
const NOW = Date.parse('2026-11-03T12:00:00.000Z');

/** Seeds original rows to exercise local-driver migration rather than fabricated presence dates. */
async function usage(install_id: string, day: string, extra = {}) {
  await getConnection().upsert('keel_usage', [
    {
      install_id,
      day,
      steps: 10,
      version: '0.4.47',
      os: 'macos',
      license_id: 'lic-1',
      received_at: '2026-11-02T12:00:00.000Z',
      runtime_ms: null,
      project_ids: null,
      ...extra,
    },
  ]);
}

describe('Keel admin snapshot', () => {
  beforeEach(async () => {
    await getConnection().delete('keel_usage', {});
    await getConnection().delete('keel_installs', {});
    await getConnection().delete('keel_install_sources', {});
  });

  it('distinguishes an empty history from measured zero', async () => {
    const empty = await keelOverview(NOW);
    assert.equal(empty.usage.runtime_ms, null);
    assert.equal(empty.usage.projects, null);
    assert.equal(empty.installs.total, 0);
    await usage('one', '2026-11-02', { runtime_ms: 0, project_ids: [] });
    const zero = await keelOverview(NOW);
    assert.equal(zero.usage.runtime_ms, 0);
    assert.equal(zero.usage.projects, 0);
  });

  it('backfills original receipt times and excludes presence markers, today and future days from usage', async () => {
    await usage('old', '', { steps: 0, received_at: '2026-09-01T00:00:00.000Z' });
    await usage('current', '2026-11-02');
    await usage('current', '2026-11-03', { steps: 999 });
    await usage('future', '2099-01-01', { steps: 999, received_at: '2026-09-01T00:00:00.000Z' });
    const view = await keelOverview(NOW);
    assert.equal(view.installs.total, 3);
    assert.equal(view.installs.active, 1);
    assert.equal(view.usage.reports, 1);
    assert.equal(view.usage.steps, 10);
    assert.deepEqual(view.period, { from: '2026-10-04', to: '2026-11-02', days: 30, active_days: 7 });
    assert.equal(view.days.length, 30);
    assert.equal(view.installs.list.find((row) => row.install_id === 'old')?.first_seen, '2026-09-01T00:00:00.000Z');
  });

  it('deduplicates projects across days per installation and exposes partial measurement coverage', async () => {
    await usage('one', '2026-11-01', { runtime_ms: 1000, project_ids: ['a'] });
    await usage('one', '2026-11-02', { runtime_ms: 2000, project_ids: ['a', 'b'] });
    await usage('two', '2026-11-02', { project_ids: ['a'] });
    const view = await keelOverview(NOW);
    assert.equal(view.usage.runtime_ms, 3000);
    assert.equal(view.usage.runtime_reports, 2);
    assert.equal(view.usage.project_reports, 3);
    assert.equal(view.usage.projects, 3);
    assert.equal(view.usage.reports, 3);
    assert.equal(view.licenses.total, 1);
    assert.equal(view.licenses.list[0].installs, 2);
  });

  it('counts only the latest current license and preserves a removed license as null', async () => {
    await usage('one', '2026-11-01', { license_id: 'old', received_at: '2026-11-01T00:00:00.000Z' });
    await usage('one', '2026-11-02', { license_id: null });
    const view = await keelOverview(NOW);
    assert.equal(view.licenses.total, 0);
    assert.equal(view.installs.list[0].license_id, null);
  });

  it('does not call a future server receipt active after a clock correction', async () => {
    await usage('future-receipt', '2026-11-02', { received_at: '2026-11-04T00:00:00Z' });
    const view = await keelOverview(NOW);
    assert.equal(view.installs.total, 1);
    assert.equal(view.installs.active, 0);
    assert.equal(view.licenses.total, 0);
  });

  it('keeps desktop participation, measured zeros and older daily reports separate across retries', async () => {
    const identity = {
      install_id: 'mobile-independent',
      version: '0.4.156',
      os: 'macos',
      license_id: null,
      report_source: 'desktop-opt-in',
    };
    await usage('old', '2026-11-02', { license_id: null });
    await recordKeelReport({ identity, reports: [] }, new Date(NOW).toISOString());
    const first = await keelOverview(NOW);
    assert.equal(first.desktop.installs.active, 1);
    assert.equal(first.desktop.usage.reports, 0);
    assert.equal(first.desktop.usage.runtime_ms, null);
    const reports = [{ day: '2026-11-02', steps: 0, project_ids: [], runtime_ms: 0 }];
    await recordKeelReport({ identity, reports }, new Date(NOW).toISOString());
    await recordKeelReport({ identity, reports }, new Date(NOW).toISOString());
    const view = await keelOverview(NOW);
    assert.equal(view.desktop.usage.reports, 1);
    assert.equal(view.desktop.usage.runtime_ms, 0);
    assert.equal(view.desktop.usage.projects, 0);
    assert.equal(view.desktop.usage.steps, 0);
    assert.equal(view.legacy.usage.steps, 10);
    assert.equal(view.legacy.installs.active, 1);
    assert.equal(view.usage.reports, 2);
  });

  it('preserves the latest receipt per source across switches while counting the installation once', async () => {
    const legacy = { install_id: 'shared', version: '1.0.0', os: 'macos', license_id: 'original' };
    const desktop = { ...legacy, version: '2.0.0', report_source: 'desktop-opt-in', license_id: null };
    const first = '2026-11-01T12:00:00.000Z';
    const second = '2026-11-02T12:00:00.000Z';
    const day = { day: '2026-10-31', steps: 7, runtime_ms: null, project_ids: null };
    await recordKeelReport({ identity: legacy, reports: [day] }, first);
    await recordKeelReport({ identity: desktop, reports: [{ ...day, day: '2026-11-01', steps: 4 }] }, second);
    const view = await keelOverview(NOW);
    assert.equal(view.installs.total, 1);
    assert.equal(view.usage.steps, 11);
    assert.equal(view.licenses.total, 0);
    assert.equal(view.legacy.latest_report, first);
    assert.equal(view.legacy.installs.list[0].steps, 7);
    assert.equal(view.legacy.licenses.list[0].license_id, 'original');
    assert.equal(view.desktop.installs.list[0].first_seen, second);
    assert.equal(view.desktop.installs.list[0].steps, 4);
    await recordKeelReport({ identity: { ...legacy, license_id: null }, reports: [] }, new Date(NOW).toISOString());
    await recordKeelReport({ identity: legacy, reports: [] }, first);
    const back = await keelOverview(NOW);
    assert.equal(back.installs.total, 1);
    assert.equal(back.desktop.latest_report, second);
    assert.equal(back.desktop.installs.active, 1);
    assert.equal(back.legacy.licenses.total, 0);
    assert.equal(back.legacy.installs.list[0].license_id, null);
  });

  it('keeps legacy check-ins from older receivers before and after a desktop switch', async () => {
    const db = getConnection();
    const old = { install_id: 'rolling', version: '1.0.0', os: 'macos', license_id: 'earlier' };
    const first = '2026-11-01T01:00:00.000Z';
    const desktopTime = '2026-11-02T01:00:00.000Z';
    const last = '2026-11-03T01:00:00.000Z';
    await db.upsert('keel_installs', [{ ...old, first_seen: first, last_seen: first }]);
    const identity = { ...old, version: '2.0.0', report_source: 'desktop-opt-in', license_id: null };
    const day = { day: '2026-11-01', steps: 4, runtime_ms: 0, project_ids: [] };
    await recordKeelReport({ identity, reports: [day] }, desktopTime);
    assert.equal((await keelOverview(NOW)).legacy.licenses.list[0]?.license_id, 'earlier');
    // A newer desktop receipt is in flight, but its combined write has not happened yet.
    const next = '2026-11-03T02:00:00.000Z';
    await db.update('keel_install_sources', { source: 'desktop-opt-in' }, { last_seen: next });
    // The old receiver updates metadata without knowing about the new report_source column.
    await db.update('keel_installs', { install_id: old.install_id }, { ...old, last_seen: last, license_id: null });
    await recordKeelReport({ identity, reports: [] }, next);
    const view = await keelOverview(NOW);
    assert.equal(view.installs.total, 1);
    assert.equal(view.legacy.latest_report, last);
    assert.equal(view.legacy.installs.list[0].first_seen, first);
    assert.equal(view.legacy.licenses.total, 0);
    assert.equal(view.desktop.latest_report, next);
    assert.equal(view.desktop.usage.steps, 4);
  });

  it('keeps presence-only receipts independent even after the other source ages out', async () => {
    const legacy = { install_id: 'shared', version: '1.0.0', os: 'macos', license_id: null };
    const desktop = { ...legacy, report_source: 'desktop-opt-in' };
    await recordKeelReport({ identity: desktop, reports: [] }, '2026-10-01T12:00:00.000Z');
    await recordKeelReport({ identity: legacy, reports: [] }, new Date(NOW).toISOString());
    const view = await keelOverview(NOW);
    assert.equal(view.desktop.installs.total, 1);
    assert.equal(view.desktop.installs.active, 0);
    assert.equal(view.legacy.installs.active, 1);
    assert.equal(view.installs.total, 1);
    assert.equal(view.usage.reports, 0);
  });

  it('bounds identity tables without truncating headline totals', async () => {
    for (let index = 0; index < 55; index++)
      await usage(`install-${index}`, '2026-11-02', { license_id: `lic-${index}` });
    const identity = {
      install_id: 'desktop',
      os: 'linux',
      version: '1.0.0',
      report_source: 'desktop-opt-in',
      license_id: null,
    };
    await recordKeelReport({ identity, reports: [] }, '2026-11-01T00:00:00.000Z');
    const view = await keelOverview(NOW);
    assert.equal(view.installs.total, 56);
    assert.equal(view.licenses.total, 55);
    assert.equal(view.installs.list.length, 50);
    assert.equal(view.licenses.list.length, 50);
    assert.equal(view.legacy.installs.total, 55);
    assert.equal(view.legacy.installs.list.length, 50);
    assert.equal(view.desktop.installs.list[0].install_id, 'desktop');
    assert.equal(view.desktop.licenses.total, 0);
  });
});
