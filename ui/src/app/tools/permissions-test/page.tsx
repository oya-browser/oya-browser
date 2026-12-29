/** A crawlable entry for the site permissions diagnostic. */
import { PERMISSIONS, toolMetadata } from '../catalog';
import { ToolPage } from '../tool-page';
/** Keep the description and canonical URL tied to the directory. */
export const metadata = toolMetadata(PERMISSIONS);
/** Opening a page never starts the test. */
export default function Page() {
  return <ToolPage tool={PERMISSIONS} />;
}
