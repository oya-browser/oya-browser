/** The import row over the saved logins: what one file does, the button, and how it went, together. */
import { useViewModel } from '../../hooks/index.ts';
import { Button, StatusLine } from '../../ui/index.ts';
import type { PasswordImportViewModel } from './import-view-model.ts';

/** Says before the press that the server gets a copy, and afterwards what each side has. */
export function ImportPasswordsRow({ vm }: { /** The import. */ vm: PasswordImportViewModel }) {
  const { busy, text, failed } = useViewModel(vm);
  return (
    <div className="settings-row">
      <div className="row-text">
        <p className="row-title">Import from a file</p>
        <p className="quiet">
          Add passwords from a CSV exported by another browser or password manager. They’re saved encrypted on this
          device for you to fill, and sent to your connected server so your agents can sign in.
        </p>
        <StatusLine live className="quiet import-result" id="password-import-status" data-failed={failed}>
          {text}
        </StatusLine>
      </div>
      <div className="settings-control">
        {/* aria-disabled, so focus stays on the button while it works. */}
        <Button variant="secondary" id="import-passwords" aria-disabled={busy} onClick={() => void vm.run()}>
          Import passwords…
        </Button>
      </div>
    </div>
  );
}
