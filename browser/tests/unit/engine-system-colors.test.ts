/**
 * The engine's system-colour table is generated from engine/system-colors.json. These tests hold
 * the committed patch to that file, so a value changed in one place and not the other fails here
 * rather than on a detector, and pin the two conversions the generator makes.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { argb, block, valueId } from '../../engine/tools/system-colors-patch.mjs';

const engine = path.resolve(import.meta.dirname, '../../engine');
const colors = JSON.parse(readFileSync(path.join(engine, 'system-colors.json'), 'utf8'));
const patch = readFileSync(path.join(engine, 'patches/native-session-system-colors.patch'), 'utf8');

describe('engine system colours', () => {
  it('the committed patch carries exactly the table generated from system-colors.json', () => {
    const added = patch.split('\n').filter((line) => line.startsWith('+') && !line.startsWith('+++'));
    const body = added.map((line) => line.slice(1)).join('\n');
    assert.ok(body.includes(block(colors).join('\n')));
  });

  it('writes a colour as Chromium reads it, alpha first', () => {
    assert.equal(argb('rgb(0, 102, 204)'), '0xFF0066CC');
    assert.equal(argb('rgba(0, 65, 198, 0.8)'), '0xCC0041C6');
  });

  it('names a colour keyword the way Blink does', () => {
    assert.equal(valueId('ThreeDFace'), 'kThreedface');
    assert.equal(valueId('ActiveText'), 'kActivetext');
  });

  it('lists every platform the engine accepts, in both schemes', () => {
    for (const platform of ['Win32', 'MacIntel', 'Linux x86_64'])
      assert.deepEqual(Object.keys(colors[platform]), ['light', 'dark']);
  });
});
