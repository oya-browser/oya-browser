/** A crawlable entry for the media codec support diagnostic. */
import { CODECS, toolMetadata } from '../catalog';
import { ToolPage } from '../tool-page';
/** Keep the description and canonical URL tied to the directory. */
export const metadata = toolMetadata(CODECS);
/** Opening a page never starts the test. */
export default function Page() {
  return <ToolPage tool={CODECS} />;
}
