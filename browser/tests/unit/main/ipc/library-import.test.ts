/** Unit tests for src/main/ipc/library-import.ts: what the shell's bookmark and history import does when macOS refuses. */
import { it } from 'node:test';
import assert from 'node:assert/strict';
import { LibraryImportHandlers } from '../../../../src/main/ipc/library-import.ts';
import { FULL_DISK_ACCESS } from '../../../../src/main/mirror/constants.ts';

/** The handlers over an import that answers `warnings`; `asked` collects the dialogs shown. */
function handlersWith(warnings: string[]) {
  const asked: string[] = [];
  const dialog = {
    showMessageBox: async (options: { /** The question. */ message: string }) => {
      asked.push(options.message);
      return { response: 1 };
    },
  };
  const libraryImport = { import: () => ({ bookmarks: 0, history: 0, warnings, unreadable: true }) };
  const deps = { libraryImport, tabs: {}, electron: { dialog }, shell: {} };
  return { asked, handlers: new LibraryImportHandlers(deps as any).handlers };
}

it('asks for Full Disk Access when macOS keeps the bookmarks private', () => {
  const { asked, handlers } = handlersWith([FULL_DISK_ACCESS]);
  handlers['import-library']({} as any, 'chrome', 'Default');
  assert.deepEqual(asked, ['Allow Oya Browser to read your other browser']);
});

it('asks nothing when a file could not be read for another reason', () => {
  const { asked, handlers } = handlersWith(['History could not be read.']);
  handlers['import-library']({} as any, 'chrome', 'Default');
  assert.deepEqual(asked, []);
});
