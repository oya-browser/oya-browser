/** A crawlable entry for the browser storage diagnostic. */
import { STORAGE, toolMetadata } from '../catalog';
import { ToolPage } from '../tool-page';
/** Keep the description and canonical URL tied to the directory. */
export const metadata = toolMetadata(STORAGE);
/** Opening a page never starts the test. */
export default function Page() {
  return <ToolPage tool={STORAGE} />;
}
