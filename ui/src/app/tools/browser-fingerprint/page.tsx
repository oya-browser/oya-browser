/** The public browser fingerprint page, with a stable URL for comparisons between sessions. */
import { FINGERPRINT, toolMetadata } from '../catalog';
import { ToolPage } from '../tool-page';

/** Search and link previews for this check. */
export const metadata = toolMetadata(FINGERPRINT);

/** Explain the check before the visitor decides to run it. */
export default function BrowserFingerprint() {
  return <ToolPage tool={FINGERPRINT} />;
}
