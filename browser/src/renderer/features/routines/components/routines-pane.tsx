/**
 * The Routines pane (`#pane-routines`): the heading with New, the banner
 * (offline, or why the list could not be read), the editor card, and a card
 * per routine, or the invitation to make a first one.
 */
import { useCallback } from 'react';
import { useViewModel } from '../../../hooks/index.ts';
import type { RendererServices } from '../../../app/services.ts';
import { ROUTINES_TEXT } from '../model/constants.ts';
import { RoutineCard } from './routine-card.tsx';
import { RoutineEditor } from './routine-editor.tsx';
import type { RoutinesSnapshot } from '../model/types.ts';
import type { RoutinesViewModel } from '../view-models/routines-view-model.ts';
import { useMenuDismiss } from '../hooks/use-menu-dismiss.ts';
import { Button, StatusLine } from '../../../ui/index.ts';
import './routines.css';

/** What the Routines pane is given. */
export interface RoutinesPaneProps {
  /** The pane. */
  routines: RoutinesViewModel;
  /** The workspace panel: the pane in view. */
  panel: RendererServices['panel'];
}

/** What the banner says: offline, why the list could not be read, or nothing. */
const bannerText = ({ online, error }: RoutinesSnapshot): string =>
  !online ? ROUTINES_TEXT.offline : error ? ROUTINES_TEXT.loadError(error) : '';

/** What the heading and the empty state are given. */
interface PartProps {
  /** The pane. */
  vm: RoutinesViewModel;
}

/** The heading: the title, and a quiet New once there are routines (`adding`); the first one is offered below instead. */
function RoutinesHead({ vm, adding }: PartProps & { /** New belongs in the heading. */ adding: boolean }) {
  return (
    <header className="pane-head">
      <h2>Routines</h2>
      {adding && (
        <Button type="button" variant="secondary" compact id="routine-new" onClick={() => vm.edit(null)}>
          {ROUTINES_TEXT.add}
        </Button>
      )}
    </header>
  );
}

/** No routines yet: what one is, and the one button that makes the first. */
function RoutinesEmpty({ vm }: PartProps) {
  return (
    <div className="routines-empty">
      <strong>{ROUTINES_TEXT.empty}</strong>
      <span>{ROUTINES_TEXT.emptyHint}</span>
      <Button type="button" variant="primary" compact id="routine-new" onClick={() => vm.edit(null)}>
        {ROUTINES_TEXT.addFirst}
      </Button>
    </div>
  );
}

/** The Routines pane, shown while the panel is on Routines. */
export function RoutinesPane({ routines: vm, panel }: RoutinesPaneProps) {
  const { pane } = useViewModel(panel);
  const state = useViewModel(vm);
  useMenuDismiss(
    state.menu !== null,
    useCallback(() => vm.closeMenu(), [vm]),
  );
  const banner = bannerText(state.snapshot);
  const list = state.snapshot.routines;
  const { open: editing } = useViewModel(vm.editor);
  return (
    <section className={pane === 'routines' ? 'dev-pane active' : 'dev-pane'} id="pane-routines" aria-label="Routines">
      <div className="routines-scroll">
        <RoutinesHead vm={vm} adding={list.length > 0 && !editing} />
        <StatusLine className="routines-banner" id="routines-banner" hidden={!banner}>
          {banner}
        </StatusLine>
        <RoutineEditor editor={vm.editor} />
        {list.length > 0 && (
          <ul className="routines-list" id="routines-list" aria-label="Saved routines">
            {list.map((routine) => (
              <RoutineCard key={routine.id} vm={vm} state={state} routine={routine} />
            ))}
          </ul>
        )}
        {!list.length && !editing && <RoutinesEmpty vm={vm} />}
      </div>
    </section>
  );
}
