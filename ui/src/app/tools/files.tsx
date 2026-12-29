/** File actions are mounted only for a finished report. Clearing it invalidates any pending work. */
import { useRef, useState, useEffect } from 'react';
import { Download, FileJson, Files } from 'lucide-react';
import { download, jsonFile } from './transfer';
import { renderPdf } from './pdf';
import { importReport } from './snapshot';
import { FILE_TIMEOUT_MS } from './constants';
import type { Test } from './use-test';
import styles from './files.module.css';
/** No file content or error detail belongs in a notice. */
const INVALID = 'This file isn’t a matching Oya report. Choose another JSON file up to 1 MB.';
/** File reads and dynamic imports can outlive the report. Revoke their right to deliver a result. */
function fileRequest(expired: () => void) {
  const request = new AbortController();
  const timer = setTimeout(() => {
    request.abort();
    expired();
  }, FILE_TIMEOUT_MS);
  request.signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
  return request;
}
/** A pending download is discarded if the snapshot changes or the page unmounts. */
function useFiles(test: Test) {
  const [notice, show] = useState('');
  const [busy, wait] = useState('');
  const owner = useRef<AbortController | null>(null);
  useEffect(() => () => owner.current?.abort(), []);
  const task = async (label: string, run: (signal: AbortSignal) => Promise<void>, message: string) => {
    owner.current?.abort();
    const request = fileRequest(() => {
      wait('');
      show('That took too long. Your results are still here. Try again or copy the report.');
    });
    owner.current = request;
    show('');
    wait(label);
    try {
      await run(request.signal);
    } catch {
      if (!request.signal.aborted) show(message);
    } finally {
      if (!request.signal.aborted) wait('');
      request.abort();
    }
  };
  const save = (type: 'json' | 'pdf') =>
    task(
      'Preparing ' + type.toUpperCase() + '…',
      async (signal) => {
        const blob = type === 'json' ? jsonFile(test.current) : await renderPdf(test.groups);
        if (!signal.aborted) download(blob, type);
      },
      'Download unavailable. Try again or copy the report.',
    );
  const compare = (file: File) =>
    task(
      'Reading JSON…',
      async (signal) => {
        const saved = await importReport(
          file,
          test.groups.map((g) => g.tool.id),
        );
        if (!signal.aborted) test.compare(saved);
      },
      INVALID,
    );
  return { notice, busy, save, compare };
}
/** Native file selection is deliberately restricted to an explicit user action. */
export function FilesBar({ test }: { /** Completed report. */ test: Test }) {
  const { notice, busy, save, compare } = useFiles(test);
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className={styles.files}>
      <div>
        <button type="button" disabled={!!busy} onClick={() => input.current?.click()}>
          <Files size={18} aria-hidden="true" />
          Compare JSON
        </button>
        <input
          hidden
          ref={input}
          type="file"
          accept=".json,application/json"
          aria-label="Choose Oya JSON"
          onChange={(e) => {
            const file = e.currentTarget.files?.[0];
            e.currentTarget.value = '';
            if (file) void compare(file);
          }}
        />
        <button type="button" disabled={!!busy} onClick={() => save('json')}>
          <FileJson size={18} aria-hidden="true" />
          Download JSON
        </button>
        <button type="button" disabled={!!busy} onClick={() => save('pdf')}>
          <Download size={18} aria-hidden="true" />
          Download PDF
        </button>
        {test.imported && (
          <button type="button" disabled={!!busy} onClick={() => test.compare()}>
            Remove comparison
          </button>
        )}
      </div>
      <p>Downloads include all current readings. Import a saved Oya JSON file to compare browsers locally.</p>
      {busy && <p aria-live="polite">{busy}</p>}
      {notice && <p role="alert">{notice}</p>}
    </div>
  );
}
