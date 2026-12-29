/** A crawlable entry for the first-party cookies diagnostic. */
import { COOKIES, toolMetadata } from '../catalog';
import { ToolPage } from '../tool-page';
/** Keep the description and canonical URL tied to the directory. */
export const metadata = toolMetadata(COOKIES);
/** Opening a page never starts the test. */
export default function Page() {
  return <ToolPage tool={COOKIES} />;
}
