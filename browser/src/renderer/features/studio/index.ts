/**
 * The workflow studio's entry: the Record pane the composition root mounts in
 * the panel, the Record button it mounts in the toolbar, its ViewModel, and the `RecordingGate` the root satisfies with
 * the control bar.
 */
export { RecordPane, type RecordPaneProps } from './components/record-pane.tsx';
export { WorkflowsPage, type WorkflowsPageProps } from './components/workflows-page.tsx';
export { RecordButton, type RecordButtonProps } from './components/record-button.tsx';
export { StudioViewModel } from './view-models/studio-view-model.ts';
export type { RecordingGate } from './view-models/studio-actions.ts';
