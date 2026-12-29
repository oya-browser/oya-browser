/** A direct landing page for the screen and viewport test. */
import { DISPLAY, toolMetadata } from '../catalog';
import { ToolPage } from '../tool-page';

/** Keep the search result tied to this check. */
export const metadata = toolMetadata(DISPLAY);

/** The check only starts on the visitor's request. */
export default function ScreenTest() {
  return <ToolPage tool={DISPLAY} />;
}
