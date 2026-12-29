/** A crawlable entry for the display preferences diagnostic. */
import { PREFERENCES, toolMetadata } from '../catalog';
import { ToolPage } from '../tool-page';
/** Keep the description and canonical URL tied to the directory. */
export const metadata = toolMetadata(PREFERENCES);
/** Opening a page never starts the test. */
export default function Page() {
  return <ToolPage tool={PREFERENCES} />;
}
