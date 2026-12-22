/**
 * The studio's full page: the same studio the panel's Record pane draws, in a
 * tab of its own with room for the steps beside their editor. It is drawn by
 * the shell over a blank web view, like the library's pages, and only while a
 * person may act on the browser.
 */
import { StudioSurface, type StudioSurfaceProps } from './record-pane.tsx';

/** What the page is drawn from. */
export interface WorkflowsPageProps extends Omit<StudioSurfaceProps, 'className'> {
  /** The tab in view is the workflows page, and a person may act on it. */
  shown: boolean;
}

/** The workflows page, or nothing on any other tab. */
export function WorkflowsPage({ shown, ...surface }: WorkflowsPageProps) {
  return shown ? <StudioSurface {...surface} className="dev-pane active studio-page" /> : null;
}
