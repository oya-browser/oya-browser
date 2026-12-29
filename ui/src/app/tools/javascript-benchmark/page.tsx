/** A crawlable entry for the javascript benchmark diagnostic. */
import { JAVASCRIPT, toolMetadata } from '../catalog';
import { ToolPage } from '../tool-page';
/** Keep the description and canonical URL tied to the directory. */
export const metadata = toolMetadata(JAVASCRIPT);
/** Opening a page never starts the test. */
export default function Page() {
  return <ToolPage tool={JAVASCRIPT} />;
}
