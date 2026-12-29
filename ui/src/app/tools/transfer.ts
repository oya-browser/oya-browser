/** Save only visitor-selected exports. In-memory URLs do not outlive the download gesture. */
import { portable, type Results } from './snapshot';
import { INDENT } from './constants';
/** Reuse the dashboard's Blob workflow with a fixed filename and revocation on failure. */
export function download(data: Blob, extension: 'pdf' | 'json') {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(data);
  link.download = 'oya-browser-lab.' + extension;
  try {
    link.click();
  } finally {
    URL.revokeObjectURL(link.href);
  }
}
/** Current, unfiltered scalar readings and numeric traces are the complete interchange format. */
export function jsonFile(current: Results) {
  return new Blob([JSON.stringify(portable(current), null, INDENT)], { type: 'application/json' });
}
