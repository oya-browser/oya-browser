/** Both local drivers backfill historical presence without creating migration-time activity. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FileConnection } from '../../../../src/platform/storage/file.ts';
import { SqliteConnection } from '../../../../src/platform/storage/sqlite.ts';
import { initializeKeelInstalls, recordKeelPresence } from '../../../../src/modules/telemetry/keel-presence.ts';

for (const kind of ['file', 'sqlite'])
  describe(`${kind} Keel presence migration`, () => {
    it('retains original first/latest receipt and a latest removed license across repeated initialization', async () => {
      const directory = mkdtempSync(join(tmpdir(), 'oya-keel-backfill-'));
      const db =
        kind === 'file' ? new FileConnection(directory) : new SqliteConnection(join(directory, 'storage.sqlite'));
      try {
        const base = { install_id: 'one', version: '0.4.47', os: 'macos', steps: 1 };
        await db.upsert('keel_usage', [
          { ...base, day: '2026-09-01', license_id: 'old', received_at: '2026-09-02T00:00:00.000Z' },
          { ...base, day: '2026-10-01', license_id: null, received_at: '2026-10-02T00:00:00.000Z' },
        ]);
        await initializeKeelInstalls(db);
        assert.deepEqual(await db.select('keel_installs'), [
          {
            install_id: 'one',
            version: '0.4.47',
            os: 'macos',
            license_id: null,
            report_source: null,
            source_seen_at: null,
            first_seen: '2026-09-02T00:00:00.000Z',
            last_seen: '2026-10-02T00:00:00.000Z',
          },
        ]);
        await recordKeelPresence(
          { install_id: 'one', version: '0.4.48', os: 'macos', license_id: 'current' },
          '2026-11-03T00:00:00.000Z',
          db,
        );
        await initializeKeelInstalls(db);
        const [current] = await db.select('keel_installs');
        assert.equal(current.license_id, 'current');
        assert.equal(current.last_seen, '2026-11-03T00:00:00.000Z');
        assert.equal(current.first_seen, '2026-09-02T00:00:00.000Z');
        const [legacy] = await db.select('keel_install_sources');
        assert.equal(legacy.source, 'legacy');
        assert.equal(legacy.first_seen, current.first_seen);
        assert.equal(legacy.last_seen, current.last_seen);
        assert.equal(legacy.license_id, 'current');
      } finally {
        await db.close();
        rmSync(directory, { recursive: true, force: true });
      }
    });

    it('starts legacy history at the first older receiver check-in after desktop opt-in', async () => {
      const directory = mkdtempSync(join(tmpdir(), 'oya-keel-rollback-'));
      const db =
        kind === 'file' ? new FileConnection(directory) : new SqliteConnection(join(directory, 'storage.sqlite'));
      try {
        const old = { install_id: 'one', version: '0.4.47', os: 'macos', license_id: 'former' };
        const desktop = { ...old, report_source: 'desktop-opt-in', license_id: null };
        const first = '2026-10-01T00:00:00.000Z';
        const next = '2026-10-02T00:00:00.000Z';
        const last = '2026-10-03T00:00:00.000Z';
        await recordKeelPresence(desktop, first, db);
        await db.update('keel_installs', { install_id: 'one' }, { ...old, last_seen: next });
        await initializeKeelInstalls(db);
        await db.update('keel_installs', { install_id: 'one' }, { last_seen: last, license_id: null });
        await initializeKeelInstalls(db);
        await initializeKeelInstalls(db);
        const [legacy] = await db.select('keel_install_sources', { source: 'legacy' });
        assert.equal(legacy.first_seen, next);
        assert.equal(legacy.last_seen, last);
        assert.equal(legacy.license_id, null);
        assert.equal((await db.select('keel_install_sources', { source: 'desktop-opt-in' }))[0].last_seen, first);
      } finally {
        await db.close();
        rmSync(directory, { recursive: true, force: true });
      }
    });

    it('migrates historical presence without usage and keeps both sources across a restart', async () => {
      const directory = mkdtempSync(join(tmpdir(), 'oya-keel-sources-'));
      const open = () =>
        kind === 'file' ? new FileConnection(directory) : new SqliteConnection(join(directory, 'storage.sqlite'));
      let db = open();
      try {
        const base = { install_id: 'one', version: '0.4.47', os: 'macos', license_id: 'former' };
        const original = '2026-10-01T00:00:00.000Z';
        const updated = '2026-11-01T00:00:00.000Z';
        await db.upsert('keel_installs', [{ ...base, first_seen: original, last_seen: original }]);
        await initializeKeelInstalls(db);
        await recordKeelPresence({ ...base, report_source: 'desktop-opt-in', license_id: null }, updated, db);
        await db.close();
        db = open();
        await initializeKeelInstalls(db);
        const rows = await db.select('keel_install_sources', {}, { order: ['last_seen', 'desc'] });
        assert.equal(rows.length, 2);
        assert.equal(rows[0].first_seen, updated);
        assert.equal(rows[0].license_id, null);
        assert.equal(rows[1].license_id, 'former');
        assert.equal(rows[1].last_seen, original);
      } finally {
        await db.close();
        rmSync(directory, { recursive: true, force: true });
      }
    });
  });
