/**
 * The model settings, so Ask works without a trip to the web console: "Sign in"
 * while this browser has no project, and the Model tab's form to pick the
 * project's provider, model and key. The form always shows what the server
 * runs on: it is built from the server's catalog, re-read whenever the tab is
 * entered, and again when the server says the settings changed elsewhere. A
 * question asked before a model was set is sent again once it is.
 */
import { ViewModel } from '../../../core/view-model.ts';
import type { OyaBrowser } from '../../../core/bridge.ts';
import { ASK_TEXT } from '../model/constants.ts';
import type { CatalogEntry, ModelStatus } from '../model/types.ts';
import { ModelPickerViewModel } from './model-picker-view-model.ts';

/** What the server said last about the project's model. */
export interface ModelSummary {
  /** The providers it offers. */
  catalog: CatalogEntry[];
  /** The provider in use. */
  provider: string;
  /** The model in use. */
  model: string;
  /** Whether a key is set. */
  hasLlmKey: boolean;
  /** Minutes a day on Oya's own model, when the key in effect is Oya's and not the person's; 0 or absent otherwise. */
  freeMinutes?: number;
  /** Effective endpoint reported by the server. */
  baseUrl?: string;
}

/** What the model settings show. */
export interface ModelSetupState {
  /** This browser belongs to a project (else "Sign in" shows, and the Model button hides). */
  signedIn: boolean;
  /** The Model tab is showing this form, so a change elsewhere must not redraw what is being edited. */
  open: boolean;
  /** Why the provider refused the key on the last question, or ''. Kept apart from `error`, which every re-read clears. */
  refusal: string;
  /** The server said a question cannot run without a key, whatever this browser last heard about one. */
  wanted: boolean;
  /** A save is on its way: Save waits, so a second press sends nothing twice. */
  saving: boolean;
  /** The last save went through and nothing has changed since: the form says so, as no card closes to show it. */
  saved: boolean;
  /** What the server said last. */
  status: ModelSummary;
  /** The provider picked in the card. */
  picked: string;
  /** The key typed. */
  key: string;
  /** Custom endpoint edited in this card. */
  baseUrl: string;
  /** Why saving failed, or ''. */
  error: string;
  /** Sign-in was opened in the system browser and the server has not said it finished. */
  signingIn: boolean;
}

/** What the key field says. */
export interface KeyHint {
  /** Its placeholder: the saved key's dots, or what a key looks like. */
  placeholder: string;
  /** The line under it. */
  help: string;
}

/** The parts of the bridge the setup cards use. */
export type ModelBridge = Pick<
  OyaBrowser,
  'modelStatus' | 'saveModelKey' | 'signInChatgpt' | 'openConsole' | 'newTab' | 'onWsStatus' | 'onSettingsChanged'
>;

/** What an unreadable status counts as: signed in with a key, so nothing nags. */
const UNSURE: ModelStatus = { signedIn: true, error: 'Could not load model settings. Try again.' };

/** The key field's placeholder and help: whether the saved key carries over (same provider), or what to paste. */
export function keyHint(status: ModelSummary, entry: CatalogEntry | undefined): KeyHint {
  const keeps = !!entry && entry.id === status.provider && status.hasLlmKey;
  const hint = entry?.hint || ASK_TEXT.keyPlaceholder;
  if (status.freeMinutes)
    return { placeholder: hint, help: `Optional. Paste your ${entry?.label || ''} key to use your own.` };
  if (keeps) return { placeholder: ASK_TEXT.keySaved, help: ASK_TEXT.keyKept };
  return { placeholder: hint, help: `Paste your ${entry?.label || ''} key.` };
}

/** Whose model Ask runs on, as the card's opening sentence: Oya's free one, said plainly, or the person's own key. */
export const modelSentence = (status: ModelSummary): string =>
  status.freeMinutes
    ? `Ask runs on Oya's model, free for ${status.freeMinutes} ${status.freeMinutes === 1 ? 'minute' : 'minutes'} a day. Add your own key to run without the daily limit.`
    : ASK_TEXT.ownKey;

/**
 * What Ask must tell a person about the model before a question can run: nothing, that no key is set, or that the
 * key was refused. Nothing for a person on Oya's free minutes, so the first run shows no setup.
 */
export const modelNeed = ({ signedIn, status, refusal, wanted }: ModelSetupState): '' | 'key' | 'refused' => {
  if (!signedIn) return '';
  if (refusal) return 'refused';
  return status.hasLlmKey && !wanted ? '' : 'key';
};

/** Before the server answers: signed in with a key, so nothing nags, and nothing being edited. */
const INITIAL: ModelSetupState = {
  ...{ signedIn: true, open: false, refusal: '', wanted: false, saving: false, saved: false },
  status: { catalog: [], provider: '', model: '', hasLlmKey: true },
  ...{ picked: '', key: '', baseUrl: '', error: '', signingIn: false },
};

/** The model settings. */
export class ModelSetupViewModel extends ViewModel<ModelSetupState> {
  /** The model list inside the form. */
  readonly picker = new ModelPickerViewModel();
  /** The main process. */
  private readonly bridge: ModelBridge;
  /** Asks again the question that waited for a model. */
  private readonly resend: () => void;
  /** A question waits for a model, and goes again once one is saved. */
  private pending = false;
  /** A question was asked while signed out, and goes once this browser is signed in. Kept apart from `pending`: every connection change re-reads the server, and that must not resend a question waiting on a rejected key. */
  private awaitingSignIn = false;

  /** Hears the connection and settings changes, and reads the server now; `resend` asks a waiting question again. */
  constructor(bridge: ModelBridge, resend: () => void) {
    super(INITIAL);
    this.bridge = bridge;
    this.resend = resend;
    this.own(bridge.onWsStatus(() => void this.refresh()));
    this.own(bridge.onSettingsChanged(() => void this.changed()));
    this.own(() => this.picker.dispose());
    void this.refresh();
  }

  /** The provider picked in the card, from the catalog. */
  get entry(): CatalogEntry | undefined {
    return this.state.status.catalog.find((p) => p.id === this.state.picked);
  }

  /** Reads what the server says now: whether this browser is signed in, and what the project runs on. */
  async refresh(): Promise<void> {
    const status = await this.load();
    const signedIn = !!status.signedIn;
    this.set({ signedIn });
    if (signedIn && !status.error) this.arrived();
  }

  /** A question was asked while signed out: keep it, and send it once this browser is signed in, where it used to fail with "Not connected". */
  waitForSignIn(): void {
    this.awaitingSignIn = true;
  }

  /** A question still waits for sign-in; signing in replaces the tab, so whoever swaps conversations carries it over. */
  get waiting(): boolean {
    return this.awaitingSignIn;
  }

  /** Signed in, for certain: the question that waited goes now, or waits on for a model. */
  private arrived(): void {
    if (!this.awaitingSignIn) return;
    this.awaitingSignIn = false;
    if (this.state.status.hasLlmKey) this.resend();
    else this.pending = true;
  }

  /** The Model tab came into view: shows what is known at once, then what the server runs now. A typed key is never drawn over. */
  async enter(): Promise<void> {
    this.set({ open: true, saved: false });
    if (!this.state.key) this.render();
    const { picked } = this.state;
    await this.load();
    // A provider picked while the server was read is the person's choice: only an untouched form is redrawn.
    if (!this.state.error && !this.state.key && this.state.picked === picked) this.render();
  }

  /** The Model tab went out of view: the typed key is forgotten with it. */
  leave(): void {
    this.set({ open: false, key: '', saved: false });
  }

  /** The server refused a question for want of a working key (`reason` when the provider refused it): Ask says so, and the question goes again once a key is saved. */
  needed(reason?: string): void {
    this.pending = true;
    this.set({ refusal: reason || '', wanted: true });
  }

  /**
   * Whether the last question waits for a key. The free minutes ran out: the notice offers "Add your own key", and
   * saving one sends the stopped question again. A new question clears it, so a later save repeats nothing.
   */
  awaitKey(waiting: boolean): void {
    this.pending = waiting;
    if (this.state.wanted) this.set({ refusal: '', wanted: false });
  }

  /** A provider chip was clicked: picks it, on its default model. */
  choose(id: string): void {
    if (id !== this.state.picked) {
      this.pick(id);
      this.set({ baseUrl: '' });
    }
  }

  /** The key was typed. */
  setKey(key: string): void {
    this.set({ key, saved: false });
  }

  /** Edits the optional provider-compatible endpoint. */
  setEndpoint(baseUrl: string): void {
    this.set({ baseUrl });
  }

  /** Saves the provider, model and key to the project, then sends a waiting question again. One save at a time. */
  async save(): Promise<void> {
    if (this.state.saving) return;
    this.set({ saving: true, saved: false });
    const saved = await this.bridge.saveModelKey(this.choice()).catch((e: Error) => ({ error: e.message }));
    this.set({ saving: false });
    if (saved?.error) return this.set({ error: saved.error });
    await this.load();
    this.settled();
  }

  /** The project has a working model now: the form says so on the server's choice, and a waiting question goes again. */
  private settled(): void {
    this.set({ key: '', saved: true, refusal: '', wanted: false });
    this.render();
    if (this.pending) this.resend();
    this.pending = false;
  }

  /** Build the saved fields without ever returning the stored credential. */
  private choice() {
    const { picked: provider, key, baseUrl } = this.state;
    return { provider, key, baseUrl, model: this.picker.state.value.trim() };
  }

  /** "Sign in with ChatGPT": the system browser signs in, and the server's settings change finishes it here. */
  async signInWithProvider(): Promise<void> {
    const started = await this.bridge.signInChatgpt().catch((e: Error) => ({ error: e.message }));
    this.set(started?.error ? { error: started.error, signingIn: false } : { error: '', signingIn: true });
  }

  /** Opens the picked provider's key page in a new tab. */
  getKey(): void {
    const url = this.entry?.keysUrl;
    if (url) void this.bridge.newTab(url);
  }

  /** "Sign in with Oya": the console signs this browser in. */
  signIn(): void {
    void this.bridge.openConsole();
  }

  /** The settings changed elsewhere: re-read them, and redraw the card unless the person is editing it. */
  private async changed(): Promise<void> {
    const editing = this.state.open && !this.state.signingIn;
    await this.refresh();
    if (!editing) this.render();
    if (this.state.signingIn) this.signedInElsewhere();
    else this.keyArrived();
  }

  /** A key was set somewhere else (the console, another tab's Model form) while a question here waited for one: Ask stops asking, and the question goes again. */
  private keyArrived(): void {
    if (!this.state.wanted || this.state.refusal || !this.state.status.hasLlmKey) return;
    this.set({ wanted: false });
    if (this.pending) this.resend();
    this.pending = false;
  }

  /** A sign-in finished in the system browser: say it is saved and ask a waiting question again. */
  private signedInElsewhere(): void {
    this.set({ signingIn: false });
    if (this.state.status.hasLlmKey) this.settled();
  }

  /** Reads the project's model from the server; unsure counts as signed in with a key. */
  private async load(): Promise<ModelStatus> {
    const status = ((await this.bridge.modelStatus().catch(() => null)) as ModelStatus | null) ?? UNSURE;
    this.loaded(status);
    return status;
  }

  /** Apply successful settings or retain the last known selection on failure. */
  private loaded(status: ModelStatus): void {
    if (status.error) return this.set({ error: status.error });
    const { catalog = [], provider = '', model = '', hasLlmKey = false, baseUrl, freeMinutes = 0 } = status;
    this.set({ error: '', status: { catalog, provider, model, hasLlmKey, baseUrl, freeMinutes } });
  }

  /** Puts the card on the server's choice: its provider, and its model on that provider. */
  private render(): void {
    const { catalog, provider, model, baseUrl = '' } = this.state.status;
    this.set({ baseUrl });
    const known = catalog.some((p) => p.id === provider);
    this.pick(known ? provider : catalog[0]?.id || '', known ? model : '');
  }

  /** Picks provider `id` and offers its models, on `model` or else its default. */
  private pick(id: string, model = ''): void {
    this.set({ picked: id });
    const entry = this.entry;
    this.picker.setModels(entry?.models ?? [], model || entry?.model || '');
  }
}
