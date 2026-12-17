/** A failed disk write cannot publish a rejected profile change through a later save. */
import { it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FileConnection } from '../../../../src/platform/storage/file.ts';

it('keeps rejected writes out of both the table cache and later autosaves', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'oya-file-save-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const db = new FileConnection(dir);
  const row = { id: 'a', owner: 'key', agent_instructions: 'original' };
  await db.upsert('personas', [row]);
  const temp = join(dir, 'personas.json.tmp');
  mkdirSync(temp);
  await assert.rejects(db.update('personas', { id: row.id }, { agent_instructions: 'rejected' }));
  await assert.rejects(db.upsert('personas', [{ id: 'b' }]));
  await assert.rejects(db.delete('personas', { id: row.id }));
  assert.deepEqual(await db.select('personas'), [row]);
  rmdirSync(temp);
  await db.upsert('personas', [{ id: row.id, name: 'later' }], { update: true });
  assert.deepEqual(await new FileConnection(dir).select('personas'), [{ ...row, name: 'later' }]);
});
