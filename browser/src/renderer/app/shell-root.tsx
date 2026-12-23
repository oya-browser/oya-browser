/**
 * The shell page: every region in the order the page lays them out, each a
 * feature's view over the ViewModels the composition root built. Its imports
 * also order the stylesheets: the design system's, the panel's, then each
 * feature's, after the page-wide ones app/main.tsx loads first.
 */
import { useEffect, useRef, type RefObject } from 'react';
import { PasswordButton, SignInBar } from '../features/passwords/index.ts';
import { NotificationsButton, NotificationsCenter } from '../features/notifications/index.ts';
import { ProfilesCard } from '../features/profiles/index.ts';
import { BrowserFooter } from './browser-footer.tsx';
import { incognito, useViewModel } from '../hooks/index.ts';
import { IconButton } from '../ui/index.ts';
import { modelOpener, type ShellViewModels } from './view-models.ts';
import { useRootEffects } from './use-root-effects.ts';
import { PanelFrame } from './panel/panel-frame.tsx';
import {
  SetupScreen,
  ReconnectOverlay,
  ShellDialog,
  UpdatePill,
  ProfileButton,
  AppVersion,
} from '../features/connection/index.ts';
import { AgentBanner, ControlBar, agentBanner, blockedActions } from '../features/control/index.ts';
import { BrandMark, ThemeSelect, PageBackdrop, Launch, useChromeRoot } from '../features/chrome/index.ts';
import { TabBar, TabCard } from '../features/tabs/index.ts';
import { BarLibrary, BookmarksBar, FindBar, ShareChipButton, Toolbar } from '../features/toolbar/index.ts';
import { LibraryPage } from '../features/library/index.tsx';
import { StartPage } from '../features/start/index.ts';
import { PlaybooksPane } from '../features/playbooks/index.ts';
import { AskPane, ModelPane } from '../features/ask/index.ts';
import { RecordButton, RecordPane, WorkflowsPage } from '../features/studio/index.ts';
import { RoutinesPane } from '../features/routines/index.ts';
import { ActionsPane, NetworkPane, SourcePane } from '../features/inspect/index.ts';
import { PageFormatSelect } from './page-format-select.tsx';

/** What the root is given. */
export interface ShellRootProps {
  /** Every ViewModel. */
  vms: ShellViewModels;
}

/** The commands button at the end of the tab bar: opens the command palette. */
function CommandsButton({ vms }: ShellRootProps) {
  return (
    <IconButton
      className="nav-btn"
      id="btn-commands"
      aria-label="Commands and settings"
      title="Commands (⌘/Ctrl K)"
      data-icon="menu"
      onClick={() => void vms.connection.dialog.open()}
      icon="menu"
    />
  );
}

/** The toolbar's end, as in Chrome: notifications, then the profile with its connection dot. */
function ToolbarEnd({ vms }: ShellRootProps) {
  return (
    <>
      <PasswordButton vm={vms.connection.passwords} />
      <NotificationsButton vm={vms.notifications} />
      <ProfileButton
        pill={vms.connection.pill}
        account={vms.connection.account}
        onOpen={() => vms.connection.profiles.toggle()}
      />
    </>
  );
}

/** Keeps keyboard focus in the row when it changes hands: on the same button, or else on the banner's own. */
function useRowFocus(banner: boolean): RefObject<string> {
  const left = useRef('');
  useEffect(() => {
    const id = left.current;
    left.current = '';
    if (!id || document.activeElement !== document.body) return;
    (document.getElementById(id) ?? document.getElementById('agent-banner-take'))?.focus();
  }, [banner]);
  return left;
}

/**
 * The row under the toolbar: the bookmarks bar, or in its place the agent banner while an agent holds the shown
 * tab, or a saved login for the sign-in form in view.
 */
function UnderToolbar({ vms }: ShellRootProps) {
  const { shown } = agentBanner(useViewModel(vms.control));
  const { offer } = useViewModel(vms.connection.passwords.signIn);
  const signIn = !!offer && !shown;
  const left = useRowFocus(shown || signIn);
  return (
    <>
      <BookmarksBar vm={vms.toolbar.bookmarks} covered={shown || signIn} left={left} />
      <AgentBanner vm={vms.control}>
        <BarLibrary vm={vms.toolbar.bookmarks} left={left} />
      </AgentBanner>
      <SignInBar passwords={vms.connection.passwords} covered={shown}>
        <BarLibrary vm={vms.toolbar.bookmarks} left={left} />
      </SignInBar>
    </>
  );
}

/** The tab bar, the toolbar under it, the bookmarks bar under that, and the find bar when it is open. */
function BrowserChrome({ vms }: ShellRootProps) {
  const { tabs, chrome, connection: c } = vms;
  const brand = <BrandMark vm={chrome.activity} />;
  return (
    <>
      <TabBar
        strip={tabs.strip}
        drag={tabs.drag}
        card={tabs.card}
        brand={brand}
        commands={<CommandsButton vms={vms} />}
      />
      <TabCard vm={tabs.card} />
      <Toolbar vm={vms.toolbar} panel={vms.panel} shell={vms.shell} trailing={<ToolbarEnd vms={vms} />}>
        <ShareChipButton vm={vms.toolbar.share} />
        <UpdatePill vm={c.updates} />
        <ControlBar vm={vms.control} />
        {incognito() ? null : <RecordButton vm={vms.studio} />}
      </Toolbar>
      <UnderToolbar vms={vms} />
      <FindBar vm={vms.toolbar.find} platform={vms.env.platform} />
    </>
  );
}

/** The workspace panel and its panes. */
function Workspace({ vms }: ShellRootProps) {
  // The panel is the shown tab's agent: its own conversation, run and orb.
  const { current: ask } = useViewModel(vms.ask);
  const { orb } = useViewModel(ask.run);
  const { pane } = useViewModel(vms.panel);
  const recordBlocked = useRecordBlocked(vms);
  return (
    <PanelFrame panel={vms.panel} orb={orb}>
      <AskPane
        key={ask.tabId ?? 'none'}
        ask={ask}
        panel={vms.panel}
        onViewPlaybook={(name) => void vms.playbooks.open(name)}
        onModel={modelOpener(vms.env, vms.panel)}
      />
      <ModelPane model={ask.model} panel={vms.panel} />
      <PlaybooksPane vm={vms.playbooks} panel={vms.panel} />
      <RoutinesPane routines={vms.routines} panel={vms.panel} />
      <ActionsPane actions={vms.inspect.actions} panel={vms.panel} />
      <NetworkPane log={vms.inspect.netLog} panel={vms.panel} />
      <RecordPane
        vm={vms.studio}
        active={pane === 'record'}
        onPage={useWorkflowsShown(vms)}
        controlBlocked={recordBlocked}
        onViewPlaybook={(name) => void vms.playbooks.open(name)}
      />
      <SourcePane source={vms.inspect.source} panel={vms.panel} />
    </PanelFrame>
  );
}

/** Whether the workflows page is the tab in view and a person may act on it: the rule the library's pages follow. */
function useWorkflowsShown(vms: ShellViewModels): boolean {
  const { tabs } = useViewModel(vms.tabs.strip);
  const { control } = useViewModel(vms.control);
  const open = tabs.find((tab) => tab.active)?.collection === 'workflows';
  return open && !(control && !control.pageInteractive && !control.interactive);
}

/** The studio as a page of its own, over the blank view of its tab. */
function Workflows({ vms }: ShellRootProps) {
  const view = (name: string) => void vms.playbooks.open(name);
  const blocked = useRecordBlocked(vms);
  return (
    <WorkflowsPage vm={vms.studio} shown={useWorkflowsShown(vms)} controlBlocked={blocked} onViewPlaybook={view} />
  );
}

/** Whether Start recording is refused right now: watch-only, and control cannot be taken. */
function useRecordBlocked(vms: ShellViewModels): boolean {
  const state = useViewModel(vms.control);
  return !!state.control && blockedActions(state).recordBlocked;
}

/** The commands and account dialog, with the appearance and format settings in its footer. */
function Dialogs({ vms }: ShellRootProps) {
  const c = vms.connection;
  const preferences = (
    <>
      <div className="settings-preference">
        <ThemeSelect vm={vms.chrome.theme} />
      </div>
      <div className="settings-preference">
        <PageFormatSelect source={vms.inspect.source} />
        <p>How your agents read web pages.</p>
      </div>
    </>
  );
  const footer = <AppVersion vm={c.updates} />;
  const models = {
    dialog: c.dialog,
    account: c.account,
    sync: c.sync,
    imports: c.imports,
    passwords: c.passwords,
    profile: c.profile,
    setup: c.setup,
  };
  return (
    <>
      <NotificationsCenter vm={vms.notifications} />
      <ProfilesCard vm={vms.connection.profiles} account={vms.connection.account} />
      <ReconnectOverlay vm={c.reconnect} />
      <ShellDialog palette={c.palette} reconnect={c.reconnect} footer={footer} preferences={preferences} {...models} />
    </>
  );
}

/** The whole shell page. */
export function ShellRoot({ vms }: ShellRootProps) {
  useRootEffects(vms.shell, vms.panel);
  useChromeRoot({ theme: vms.chrome.theme, activity: vms.chrome.activity, shell: vms.shell });
  return (
    <>
      <SetupScreen vm={vms.connection.setup} agents={vms.connection.agents} imports={vms.connection.imports} />
      <BrowserChrome vms={vms} />
      <PageBackdrop vm={vms.chrome.backdrop} />
      <StartPage vm={vms.start} />
      <LibraryPage vms={vms} />
      <Workflows vms={vms} />
      <Launch vm={vms.chrome.launch} />
      <Workspace vms={vms} />
      <BrowserFooter vms={vms} />
      <Dialogs vms={vms} />
    </>
  );
}
