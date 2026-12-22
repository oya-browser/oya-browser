/**
 * "Sign in with Oya", while this browser has no project: shown in Ask, and in
 * the Model tab where there is no model to set until then.
 */
import { useViewModel } from '../../../hooks/index.ts';
import { Button } from '../../../ui/index.ts';
import type { ModelSetupViewModel } from '../view-models/model-setup-view-model.ts';

/** What the card is given. */
export interface SignInCardProps {
  /** Knows whether this browser is signed in, and signs it in. */
  model: ModelSetupViewModel;
  /** The card's id (its button is `<id>-button`); each pane's card has its own. */
  id: string;
  /** What signing in is for, in this pane. */
  title: string;
}

/** The card, hidden once signed in. */
export function SignInCard({ model, id, title }: SignInCardProps) {
  const { signedIn } = useViewModel(model);
  return (
    <div className="chat-card" id={id} hidden={signedIn}>
      <h2>{title}</h2>
      <p>Ask runs on your Oya project. Signing in takes one click in your web browser.</p>
      <Button type="button" variant="primary" compact block id={id + '-button'} onClick={() => model.signIn()}>
        Sign in with Oya
      </Button>
    </div>
  );
}
