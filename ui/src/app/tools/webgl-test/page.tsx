/** The public WebGL test page, with a stable URL for comparisons between sessions. */
import { WEBGL, toolMetadata } from '../catalog';
import { ToolPage } from '../tool-page';

/** Search and link previews for this check. */
export const metadata = toolMetadata(WEBGL);

/** Explain the check before the visitor decides to run it. */
export default function WebGLTest() {
  return <ToolPage tool={WEBGL} />;
}
