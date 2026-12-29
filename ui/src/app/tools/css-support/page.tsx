/** A crawlable entry for the css support diagnostic. */
import { CSS, toolMetadata } from '../catalog';
import { ToolPage } from '../tool-page';
/** Keep the description and canonical URL tied to the directory. */
export const metadata = toolMetadata(CSS);
/** Opening a page never starts the test. */
export default function Page() {
  return <ToolPage tool={CSS} />;
}
