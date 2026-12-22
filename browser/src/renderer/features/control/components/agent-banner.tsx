/**
 * The banner over a tab an agent holds: it says an agent is working there and
 * how to stop it. It takes the bookmarks bar's row, so the page under it keeps
 * its size and the agent's next click lands where it aimed.
 */
import { useEffect, useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';
import { useViewModel } from '../../../hooks/index.ts';
import { agentBanner, type ControlViewModel } from '../view-models/control-view-model.ts';
import { BANNER } from '../model/constants.ts';
import './agent-banner.css';

/** What the banner is given. */
export interface AgentBannerProps {
  /** The control ViewModel. */
  vm: ControlViewModel;
  /** What the row still offers from the bar it replaced: Bookmarks, History and Downloads. */
  children?: ReactNode;
}

/**
 * The banner went while its button had focus: focus goes to the mode switch's side that can be pressed, once
 * the handoff settles (both sides are disabled until then), unless the person has moved on. Answers the flag
 * the button raises as it goes.
 */
function useFocusReturn(settled: boolean): RefObject<boolean> {
  const owed = useRef(false);
  useEffect(() => {
    if (!settled || !owed.current) return;
    owed.current = false;
    if (document.activeElement !== document.body) return;
    document.querySelector<HTMLElement>('.control-switch button:not(:disabled)')?.focus();
  });
  return owed;
}

/** The banner. Its status stays mounted, so a screen reader hears each appearance once. */
export function AgentBanner({ vm, children }: AgentBannerProps) {
  const { shown, canTake, busy } = agentBanner(useViewModel(vm));
  const owed = useFocusReturn(!shown && !busy);
  return (
    <>
      <span className="sr-only" role="status">
        {shown ? `${BANNER.working} ${canTake ? BANNER.stop : ''}` : ''}
      </span>
      {shown && (
        <div className="agent-banner" id="agent-banner">
          <span className="control-orbit" aria-hidden="true"></span>
          <span className="agent-banner-text" aria-hidden="true">
            {BANNER.working} {canTake && <span className="agent-banner-stop">{BANNER.stop}</span>}
          </span>
          {children}
          {canTake && <TakeButton busy={busy} owed={owed} onTake={() => void vm.toggle()} />}
        </div>
      )}
    </>
  );
}

/** What the button is given. */
interface TakeButtonProps {
  /** A takeover is being confirmed or under way. */
  busy: boolean;
  /** Raised when the button goes while it has focus. */
  owed: RefObject<boolean>;
  /** Take over. */
  onTake: () => void;
}

/** Switch to Human Mode. aria-disabled rather than disabled while busy, so cancelling leaves focus on it. */
function TakeButton({ busy, owed, onTake }: TakeButtonProps) {
  const button = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const node = button.current;
    return () => {
      if (node && document.activeElement === node) owed.current = true;
    };
  }, [owed]);
  return (
    <button
      ref={button}
      id="agent-banner-take"
      className="solid-button button-compact"
      aria-disabled={busy}
      onClick={onTake}
    >
      {BANNER.take}
    </button>
  );
}
