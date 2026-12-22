/** Recording attribution: a frame's owner path is resolved, or left unnamed, never guessed. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { captureDocument } from '../../../../src/main/native/recording-document.ts';
/** A page with one embedded frame; `named` gives both the patched engine's owner lookup. */
function page(named: boolean) {
  const token = named ? { _oyaOwnerFrameToken: () => 'token' } : {};
  const run = (answer: string) => async (code: string) => (code.includes('documentId') ? 'doc' : answer);
  const top: any = { detached: false, parent: null, url: 'https://a.test/', frames: [], ...token };
  top._executeJavaScriptInOyaWorld = run('iframe[id=pay]');
  const child: any = { detached: false, parent: top, url: 'https://b.test/', frames: [], ...token };
  child._executeJavaScriptInOyaWorld = run('');
  top.frames.push(child);
  return { contents: { isDestroyed: () => false, mainFrame: top } as any, top, child };
}
test('the page itself has an empty path on every engine', async () => {
  const { contents, top } = page(false);
  assert.deepEqual((await captureDocument(contents, top)).frames, []);
});
test('an embedded frame has no path where the engine cannot name its owner', async () => {
  const { contents, child } = page(false);
  const document = await captureDocument(contents, child);
  assert.equal(document.frames, null);
  assert.equal(document.url, 'https://b.test/');
});
test('an embedded frame keeps its owner path where the engine can name it', async () => {
  const { contents, child } = page(true);
  assert.deepEqual((await captureDocument(contents, child)).frames, ['iframe[id=pay]']);
});
