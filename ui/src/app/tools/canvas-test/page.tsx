/** A direct landing page for the Canvas test. */
import { CANVAS, toolMetadata } from '../catalog';
import { ToolPage } from '../tool-page';

/** Keep the search result tied to this check. */
export const metadata = toolMetadata(CANVAS);

/** The check only starts on the visitor's request. */
export default function CanvasTest() {
  return <ToolPage tool={CANVAS} />;
}
