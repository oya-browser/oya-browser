/**
 * The Record pane (#pane-record): the workflow header, the record and
 * test-run controls, what blocks a run, the save card (together .studio-top),
 * the studio tabs and their panels. The stylesheet shows each part per stage
 * from #pane-record[data-stage].
 */
import { useRef, type KeyboardEvent } from 'react';
import { useViewModel } from '../../../hooks/index.ts';
import { Button, Tab, TabList } from '../../../ui/index.ts';
import './studio.css';
import { STUDIO_TABS, TAB_LABELS } from '../model/constants.ts';
import { studioMode, type StudioState } from '../model/studio-model.ts';
import type { StudioViewModel } from '../view-models/studio-view-model.ts';
import { SlotStatus } from './fields.tsx';
import { StudioHeader, RecordControls, StudioNotes } from './studio-header.tsx';
import { FinishCard } from './finish-card.tsx';
import { StepsTab } from './steps-tab.tsx';
import { RunTab } from './run-tab.tsx';
import { CodeTab } from './code-tab.tsx';

/** What the Record pane is drawn from. */
export interface RecordPaneProps {
  /** Opens the saved workflow in the project library. */
  onViewPlaybook?: (name: string) => void;
  /** The studio. */
  vm: StudioViewModel;
  /** The panel shows this pane. */
  active?: boolean;
  /** The page is watch-only and control cannot be taken, so the record button is refused (from the control feature). */
  controlBlocked?: boolean;
  /** The studio's full page is the tab in view, so the studio is drawn there instead. */
  onPage?: boolean;
}

/** What the studio is drawn from, wherever it is mounted. */
export interface StudioSurfaceProps extends Pick<RecordPaneProps, 'vm' | 'controlBlocked' | 'onViewPlaybook'> {
  /** The classes of the place it is mounted in. */
  className: string;
}

/** What the panel says while the studio is open as a page. */
const ON_PAGE = 'This workflow is open in the Workflows tab.';

/** What every part of the pane is drawn from. */
export interface StudioPartProps {
  /** The studio. */
  vm: StudioViewModel;
  /** Its state now. */
  state: StudioState;
}

/** The Record pane. While the studio's full page is the tab in view, the studio is drawn there and this says so. */
export function RecordPane({ active = false, onPage = false, ...surface }: RecordPaneProps) {
  if (onPage) return <PageStub active={active} />;
  return <StudioSurface {...surface} className={active ? 'dev-pane active' : 'dev-pane'} />;
}

/** What the panel shows in place of the studio while its full page is in view: one studio is drawn at a time. */
function PageStub({ active }: Pick<RecordPaneProps, 'active'>) {
  return (
    <section
      className={active ? 'dev-pane active studio-stub' : 'dev-pane studio-stub'}
      aria-label="Workflow workspace"
    >
      <p>{ON_PAGE}</p>
    </section>
  );
}

/** The studio itself (#pane-record), in the panel or as a page: `className` says where. */
export function StudioSurface({ vm, controlBlocked = false, onViewPlaybook, className }: StudioSurfaceProps) {
  const state = useViewModel(vm);
  return (
    <section
      className={className}
      id="pane-record"
      data-stage={studioMode(state).stage}
      aria-label="Workflow workspace"
    >
      <div className="studio-top">
        <StudioHeader vm={vm} state={state} />
        <RecordControls vm={vm} state={state} controlBlocked={controlBlocked} />
        <StudioNotes vm={vm} state={state} />
        <SlotStatus slot="record-result" message={state.messages['record-result']} />
        <FinishCard vm={vm} state={state} />
        <ViewPlaybook state={state} onViewPlaybook={onViewPlaybook} />
      </div>
      <StudioTabs vm={vm} state={state} />
      <StudioPanels vm={vm} state={state} />
    </section>
  );
}

/** Once saved, the way to the playbook in the project library. */
function ViewPlaybook({
  state,
  onViewPlaybook,
}: Pick<StudioSurfaceProps, 'onViewPlaybook'> & Pick<StudioPartProps, 'state'>) {
  if (!state.snapshot?.saved || !onViewPlaybook) return null;
  return (
    <div className="studio-view-playbook">
      <Button variant="secondary" id="record-view-playbook" onClick={() => onViewPlaybook(state.name)}>
        View playbook
      </Button>
    </div>
  );
}

/** The Steps, Run and Code panels; only the chosen one shows. */
function StudioPanels({ vm, state }: StudioPartProps) {
  const hidden = (tab: string) => state.tab !== tab;
  return (
    <div className="studio-scroll">
      <section id="studio-steps" role="tabpanel" hidden={hidden('steps')}>
        <StepsTab vm={vm} state={state} />
      </section>
      <section id="studio-run" role="tabpanel" hidden={hidden('run')}>
        <RunTab vm={vm} state={state} />
      </section>
      <section id="studio-code" role="tabpanel" hidden={hidden('code')}>
        <CodeTab vm={vm} state={state} />
      </section>
    </div>
  );
}

/** Steps, Run and Code; the arrows move between them and focus follows. */
export function StudioTabs({ vm, state }: StudioPartProps) {
  const list = useRef<HTMLDivElement>(null);
  const onKeyDown = (event: KeyboardEvent) => {
    const tab = vm.tabKey(event.key);
    if (!tab) return;
    event.preventDefault();
    list.current?.querySelector<HTMLElement>(`[data-studio="${tab}"]`)?.focus();
  };
  return (
    <TabList className="studio-tabs" aria-label="Workflow view" ref={list}>
      {STUDIO_TABS.map((tab) => (
        <Tab
          key={tab}
          selected={state.tab === tab}
          data-studio={tab}
          onClick={() => vm.selectTab(tab)}
          onKeyDown={onKeyDown}
        >
          {TAB_LABELS[tab]}
        </Tab>
      ))}
    </TabList>
  );
}
