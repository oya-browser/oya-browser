/**
 * The toolbar's Record button, beside Assistant: one click opens the panel on
 * Record and starts recording the tab; while recording it reads Stop, and the
 * click ends the recording on the save card. A captured workflow not yet saved
 * reads Resume; once saved, Record starts a new one. It presses the same path as
 * the record shortcut, so the control gate and the pane's own button stay in step.
 */
import { useViewModel } from '../../../hooks/index.ts';
import { recordButtonLook } from '../model/studio-model.ts';
import type { StudioViewModel } from '../view-models/studio-view-model.ts';

/** What the Record button is drawn from. */
export interface RecordButtonProps {
  /** The workflow studio, which owns the recording. */
  vm: StudioViewModel;
}

/** The Record button. */
export function RecordButton({ vm }: RecordButtonProps) {
  const look = recordButtonLook(useViewModel(vm), navigator.platform);
  return (
    <button
      className={look.recording ? 'dev-btn record-button recording' : 'dev-btn record-button'}
      id="btn-record"
      title={look.title}
      aria-pressed={look.recording}
      aria-busy={look.busy}
      onClick={() => void vm.actions.recordFromToolbar()}
    >
      <span className="record-dot" aria-hidden="true" />
      <span className="button-label">{look.label}</span>
    </button>
  );
}
