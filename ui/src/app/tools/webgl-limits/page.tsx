/** A crawlable entry for the webgl limits diagnostic. */
import { GRAPHICS, toolMetadata } from '../catalog';
import { ToolPage } from '../tool-page';
/** Keep the description and canonical URL tied to the directory. */
export const metadata = toolMetadata(GRAPHICS);
/** Opening a page never starts the test. */
export default function Page() {
  return <ToolPage tool={GRAPHICS} />;
}
