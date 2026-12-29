/** A direct landing page for the Web Audio test. */
import { AUDIO, toolMetadata } from '../catalog';
import { ToolPage } from '../tool-page';

/** Keep the search result tied to this check. */
export const metadata = toolMetadata(AUDIO);

/** The check only starts on the visitor's request. */
export default function AudioTest() {
  return <ToolPage tool={AUDIO} />;
}
