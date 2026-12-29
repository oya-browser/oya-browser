/** A crawlable entry for the privacy signals diagnostic. */
import { PRIVACY, toolMetadata } from '../catalog';
import { ToolPage } from '../tool-page';
/** Keep the description and canonical URL tied to the directory. */
export const metadata = toolMetadata(PRIVACY);
/** Opening a page never starts the test. */
export default function Page() {
  return <ToolPage tool={PRIVACY} />;
}
