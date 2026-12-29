/** A crawlable entry for the frame pacing diagnostic. */
import { FRAMES, toolMetadata } from '../catalog';
import { ToolPage } from '../tool-page';
/** Keep the description and canonical URL tied to the directory. */
export const metadata = toolMetadata(FRAMES);
/** Opening a page never starts the test. */
export default function Page() {
  return <ToolPage tool={FRAMES} />;
}
