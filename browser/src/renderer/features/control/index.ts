/**
 * The control feature's entry: the control bar (who drives the browser, Take
 * control), its ViewModel, and `blockedActions`, which the root reads to
 * refuse recording while the page is watch-only.
 */
export { ControlBar } from './components/control-bar.tsx';
export { AgentBanner } from './components/agent-banner.tsx';
export { ControlViewModel, agentBanner, blockedActions } from './view-models/control-view-model.ts';
export { ACTION_ID as CONTROL_ACTION_ID } from './model/constants.ts';
