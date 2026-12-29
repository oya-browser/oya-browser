/** A crawlable entry for the network conditions diagnostic. */
import { NETWORK, toolMetadata } from '../catalog';
import { ToolPage } from '../tool-page';
/** Keep the description and canonical URL tied to the directory. */
export const metadata = toolMetadata(NETWORK);
/** Opening a page never starts the test. */
export default function Page() {
  return <ToolPage tool={NETWORK} />;
}
