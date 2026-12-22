/**
 * The Ask pane (`#pane-chat`): New chat (ask-toolbar.tsx), the Sign in card,
 * the notice that a model is needed, the conversation, and the input bar.
 */
import { ASK_TEXT } from '../model/constants.ts';
import { useViewModel } from '../../../hooks/index.ts';
import { Button, Icon } from '../../../ui/index.ts';
import './ask.css';
import type { RendererServices } from '../../../app/services.ts';
import type { AskViewModel } from '../view-models/ask-view-model.ts';
import { SignInCard } from './sign-in-card.tsx';
import { modelNeed } from '../view-models/model-setup-view-model.ts';
import { AskToolbar } from './ask-toolbar.tsx';
import { Messages } from './messages.tsx';
import { Composer } from './composer.tsx';

/** What the Ask pane is given. */
export interface AskPaneProps {
  /** Opens the saved playbook in the library. */
  onViewPlaybook?: (name: string) => void;
  /** The conversation and its collaborators. */
  ask: AskViewModel;
  /** The workspace panel: the pane in view, and whether it is open. */
  panel: RendererServices['panel'];
  /** Opens the Model tab on its key field: the one place the model is set. */
  onModel: () => void;
}

/** What the pane's cards are given. */
interface AskPartProps {
  /** The conversation and its collaborators. */
  ask: AskViewModel;
}

/** A question cannot run for want of a model, or the key was refused: says so, and opens the Model tab where it is fixed. */
function ModelNotice({ ask, onModel }: AskPartProps & Pick<AskPaneProps, 'onModel'>) {
  const state = useViewModel(ask.model);
  const need = modelNeed(state);
  if (!need) return null;
  const text = ASK_TEXT.modelNeed[need];
  return (
    <div className="chat-card" id="chat-model-need" role="status">
      <h2>{text.title}</h2>
      <p>{state.refusal || text.body}</p>
      <Button type="button" variant="primary" compact block id="chat-model-setup" onClick={onModel}>
        {text.action}
      </Button>
    </div>
  );
}

/** Explicit continuation retains the conversation while starting another bounded run. */
function StepLimitCard({ ask }: AskPartProps) {
  const { limited, sending } = useViewModel(ask);
  if (!limited) return null;
  return (
    <div className="chat-card" role="status">
      <h2>This run reached its step limit</h2>
      <p>Continue from the current page with a fresh run budget. Your account’s usage allowance still applies.</p>
      <Button variant="primary" compact disabled={sending} onClick={() => void ask.continueRun()}>
        Continue task
      </Button>
      <Button disabled={sending} onClick={() => ask.clear()}>
        Start new task
      </Button>
    </div>
  );
}

/** Today's free steps are used up: what a free account adds, and the way to make one. */
function TrialCard({ ask }: AskPartProps) {
  const { trialSpent } = useViewModel(ask);
  if (!trialSpent) return null;
  return (
    <div className="chat-card trial-card" role="status">
      <span className="trial-card-mark" aria-hidden="true">
        <Icon name="spark" />
      </span>
      <h2>{ASK_TEXT.trialTitle}</h2>
      <p>{ASK_TEXT.trialBody}</p>
      <ul className="trial-card-perks">
        {ASK_TEXT.trialPerks.map((perk) => (
          <li key={perk}>{perk}</li>
        ))}
      </ul>
      <div className="chat-card-actions">
        <Button onClick={() => ask.dismissTrial()}>{ASK_TEXT.trialLater}</Button>
        <Button variant="primary" compact onClick={() => ask.createAccount()}>
          {ASK_TEXT.trialCreate}
        </Button>
      </div>
    </div>
  );
}

/** The Ask pane, shown while the panel is on Ask. */
export function AskPane({ ask, panel, onViewPlaybook, onModel }: AskPaneProps) {
  const { pane } = useViewModel(panel);
  return (
    <div className={pane === 'chat' ? 'dev-pane active' : 'dev-pane'} id="pane-chat">
      <AskToolbar ask={ask} />
      <SignInCard model={ask.model} id="chat-signin" title={ASK_TEXT.askSignIn} />
      <Messages ask={ask} onViewPlaybook={onViewPlaybook} onModel={onModel} />
      <StepLimitCard ask={ask} />
      <TrialCard ask={ask} />
      <ModelNotice ask={ask} onModel={onModel} />
      <Composer ask={ask} panel={panel} onModel={onModel} />
    </div>
  );
}
