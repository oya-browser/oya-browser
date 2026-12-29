/** A crawlable entry for the navigation timing diagnostic. */
import { TIMING, toolMetadata } from '../catalog';
import { ToolPage } from '../tool-page';
/** Keep the description and canonical URL tied to the directory. */
export const metadata = toolMetadata(TIMING);
/** Opening a page never starts the test. */
export default function Page() {
  return <ToolPage tool={TIMING} />;
}
