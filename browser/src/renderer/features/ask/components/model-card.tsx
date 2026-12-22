/**
 * The Model tab (`#pane-model`): the one place the project's model is set. Its
 * form (`#chat-model`) has the provider chips, the model picker, the key, and
 * Save; signed out, it offers sign-in, as there is no model to set until then.
 */
import { useEffect } from 'react';
import { useViewModel } from '../../../hooks/index.ts';
import { Button } from '../../../ui/index.ts';
import './model-card.css';
import { ASK_TEXT } from '../model/constants.ts';
import { keyHint, modelSentence, type ModelSetupViewModel } from '../view-models/model-setup-view-model.ts';
import { ModelPicker } from './model-picker.tsx';
import { SignInCard } from './sign-in-card.tsx';
import type { RendererServices } from '../../../app/services.ts';

/** What the form's parts are given. */
interface ModelCardProps {
  /** The model settings. */
  model: ModelSetupViewModel;
}

/** The provider chips: one radio per provider in the server's catalog. */
function ProviderChips({ model }: ModelCardProps) {
  const { status, picked } = useViewModel(model);
  return (
    <div
      className="provider-chips"
      id="chat-model-provider"
      role="radiogroup"
      aria-labelledby="chat-model-provider-label"
    >
      {status.catalog.map((p) => (
        <button
          key={p.id}
          type="button"
          className="provider-chip"
          role="radio"
          data-provider={p.id}
          aria-checked={p.id === picked}
          onClick={() => model.choose(p.id)}
        >
          <span className="provider-mark">{p.label.slice(0, 1)}</span>
          <span className="provider-name">{p.label}</span>
        </button>
      ))}
    </div>
  );
}

/** The key field, with what it expects. */
function KeyField({ model }: ModelCardProps) {
  const { key, status } = useViewModel(model);
  const hint = keyHint(status, model.entry);
  return (
    <div className="model-field">
      <label className="model-label" htmlFor="chat-model-key">
        API key
      </label>
      <input
        type="password"
        id="chat-model-key"
        autoComplete="off"
        spellCheck={false}
        aria-describedby="chat-model-key-help"
        placeholder={hint.placeholder}
        value={key}
        onChange={(e) => model.setKey(e.target.value)}
      />
      <span className="model-help" id="chat-model-key-help">
        {hint.help}
      </span>
    </div>
  );
}

/** Whether the picked provider is signed in to and has no sign-in on the project yet: the card offers sign-in, not Save. */
const needsSignIn = (model: ModelSetupViewModel) =>
  !!model.entry?.signIn && !(model.state.status.provider === model.entry.id && model.state.status.hasLlmKey);

/** In place of the key field for a provider that is signed in to: what it uses, and the wait once started. */
function SignInField({ model }: ModelCardProps) {
  const { signingIn } = useViewModel(model);
  return (
    <div className="model-field">
      <span className="model-help" id="chat-model-signin-help">
        {signingIn ? ASK_TEXT.signInWaiting : ASK_TEXT.signInHelp}
      </span>
    </div>
  );
}

/** The key and endpoint fields, or the sign-in line for a provider signed in to. */
function Credentials({ model }: ModelCardProps) {
  useViewModel(model);
  if (model.entry?.signIn) return <SignInField model={model} />;
  return (
    <>
      <KeyField model={model} />
      <EndpointField model={model} />
    </>
  );
}

/** The form's buttons: Get a key and Save (which waits while a save is on its way), or Sign in with ChatGPT until the project is signed in. */
function CardActions({ model }: ModelCardProps) {
  const { saving, saved, status } = useViewModel(model);
  return (
    <div className="chat-card-actions">
      <Button type="button" id="chat-model-get" hidden={!!model.entry?.signIn} onClick={() => model.getKey()}>
        Get a key
      </Button>
      <span className="model-saved" id="chat-model-saved" role="status">
        {saved ? ASK_TEXT.modelSaved : ''}
      </span>
      {needsSignIn(model) ? (
        <Button
          type="button"
          variant="primary"
          compact
          id="chat-model-signin"
          onClick={() => void model.signInWithProvider()}
        >
          {ASK_TEXT.signInButton}
        </Button>
      ) : (
        <Button
          type="submit"
          variant="primary"
          compact
          id="chat-model-save"
          disabled={saving}
          aria-busy={saving}
          hidden={!status.catalog.length}
        >
          {saving ? ASK_TEXT.modelSaving : 'Save'}
        </Button>
      )}
    </div>
  );
}

/** The pane's heading ("Connect an AI model" until the project has a key, then "AI model"), and whose model Ask runs on. */
function ModelCardHead({ model }: ModelCardProps) {
  const { status } = useViewModel(model);
  return (
    <>
      <header className="pane-head">
        <h2 id="chat-model-title">{status.hasLlmKey ? ASK_TEXT.modelTitle : ASK_TEXT.connectTitle}</h2>
      </header>
      <p className="model-sentence">{modelSentence(status)}</p>
    </>
  );
}

/** Advanced endpoint configuration shares the project's existing server setting. */
function EndpointField({ model }: ModelCardProps) {
  const { baseUrl } = useViewModel(model);
  return (
    <details>
      <summary>Advanced endpoint</summary>
      <label className="model-field">
        API base URL
        <input
          type="url"
          value={baseUrl}
          placeholder="Provider default"
          onChange={(e) => model.setEndpoint(e.target.value)}
        />
        <span className="model-help">Leave empty to use the provider default.</span>
      </label>
    </details>
  );
}

/** The form: what the project's model is, and the fields to change it. */
function ModelForm({ model }: ModelCardProps) {
  const { error, refusal } = useViewModel(model);
  return (
    <form
      className="chat-card model-card model-form"
      id="chat-model"
      onSubmit={(e) => (e.preventDefault(), void model.save())}
    >
      <ModelCardHead model={model} />
      <div className="model-field">
        <span className="model-label" id="chat-model-provider-label">
          Provider
        </span>
        <ProviderChips model={model} />
      </div>
      <div className="model-field">
        <span className="model-label" id="chat-model-model-label">
          Model
        </span>
        <ModelPicker picker={model.picker} />
      </div>
      <Credentials model={model} />
      <p className="chat-card-error" id="chat-model-error" role="alert" hidden={!(error || refusal)}>
        {error || refusal}
      </p>
      <CardActions model={model} />
    </form>
  );
}

/** What the Model tab is given. */
export interface ModelPaneProps extends ModelCardProps {
  /** The workspace panel: the pane in view. */
  panel: RendererServices['panel'];
}

/** The Model tab. Entering it re-reads the server; leaving it forgets a typed key. */
export function ModelPane({ model, panel }: ModelPaneProps) {
  const { pane } = useViewModel(panel);
  const { signedIn } = useViewModel(model);
  const active = pane === 'model';
  useEffect(() => {
    if (!active) return;
    void model.enter();
    return () => model.leave();
  }, [active, model]);
  return (
    <div className={active ? 'dev-pane active' : 'dev-pane'} id="pane-model">
      <SignInCard model={model} id="model-signin" title={ASK_TEXT.modelSignIn} />
      {signedIn && <ModelForm model={model} />}
    </div>
  );
}
