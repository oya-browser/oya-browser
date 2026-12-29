/** A crawlable entry for the input devices diagnostic. */
import { INPUT, toolMetadata } from '../catalog';
import { ToolPage } from '../tool-page';
/** Keep the description and canonical URL tied to the directory. */
export const metadata = toolMetadata(INPUT);
/** Opening a page never starts the test. */
export default function Page() {
  return <ToolPage tool={INPUT} />;
}
