/** The public browser compatibility page, with a stable URL for comparisons between sessions. */
import { COMPATIBILITY, toolMetadata } from '../catalog';
import { ToolPage } from '../tool-page';

/** Search and link previews for this check. */
export const metadata = toolMetadata(COMPATIBILITY);

/** Explain the check before the visitor decides to run it. */
export default function BrowserCompatibility() {
  return <ToolPage tool={COMPATIBILITY} />;
}
