/**
 * Unit tests for the model settings: signed out shows "Sign in", a project
 * with no model makes Ask say so, the Model tab's form opens on what the
 * server runs, and saving sends a waiting question again.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ModelSetupViewModel,
  keyHint,
  modelNeed,
  modelSentence,
} from '../../../../../../src/renderer/features/ask/view-models/model-setup-view-model.ts';
import { triggerText } from '../../../../../../src/renderer/features/ask/model/model-search.ts';
import { fakeBridge } from '../../../support/bridge.ts';
import { settle } from '../support.ts';

/** A project on OpenAI's gpt-4.1, offered OpenAI and OpenRouter. */
const ON_OPENAI = {
  signedIn: true,
  hasLlmKey: true,
  provider: 'openai',
  model: 'gpt-4.1',
  catalog: [
    {
      id: 'openai',
      label: 'OpenAI',
      hint: 'sk-...',
      keysUrl: 'https://platform.openai.com/api-keys',
      model: 'gpt-4o-mini',
      models: [
        { id: 'gpt-4o-mini', label: 'GPT-4o mini' },
        { id: 'gpt-4.1', label: 'GPT-4.1' },
      ],
    },
    {
      id: 'openrouter',
      label: 'OpenRouter',
      hint: 'sk-or-...',
      keysUrl: 'https://openrouter.ai/keys',
      model: 'anthropic/claude-sonnet-5',
      models: [{ id: 'anthropic/claude-sonnet-5', label: 'Claude Sonnet 5' }],
    },
  ],
};

/** Setup cards over a fake bridge whose modelStatus is `status`, once the first read is in. */
async function setup(status: unknown, answers: Record<string, unknown> = {}) {
  const fake = fakeBridge({ modelStatus: status, ...answers });
  const resent: number[] = [];
  const vm = new ModelSetupViewModel(fake.bridge, () => resent.push(1));
  await settle();
  return { fake, vm, resent };
}

/** The model the picker's button names. */
const modelName = (vm: ModelSetupViewModel) => triggerText(vm.picker.state.models, vm.picker.state.value).name;

describe('ModelSetupViewModel', () => {
  it('asks a signed-out browser to sign in, and signs in through the console', async () => {
    const { fake, vm } = await setup({ signedIn: false, hasLlmKey: true });
    assert.equal(vm.state.signedIn, false);
    assert.equal(modelNeed(vm.state), '');
    vm.signIn();
    assert.equal(fake.called('openConsole').length, 1);
  });

  it('says Ask runs on Oya’s free model, with an empty optional key field, never a "saved" key the person did not enter', async () => {
    const { vm } = await setup({ ...ON_OPENAI, freeMinutes: 30 });
    assert.equal(modelNeed(vm.state), '', 'the first run on the free minutes shows no setup');
    assert.match(modelSentence(vm.state.status), /runs on Oya's model, free for 30 minutes a day/);
    const hint = keyHint(vm.state.status, ON_OPENAI.catalog[0]);
    assert.deepEqual(hint, { placeholder: 'sk-...', help: 'Optional. Paste your OpenAI key to use your own.' });
    const own = await setup(ON_OPENAI);
    assert.match(modelSentence(own.vm.state.status), /runs on your own key/);
    assert.match(keyHint(own.vm.state.status, ON_OPENAI.catalog[0]).placeholder, /saved/);
  });

  it('tells Ask nothing while signed out, even when a question needs a key', async () => {
    const { vm } = await setup({ signedIn: false });
    vm.needed();
    assert.equal(modelNeed(vm.state), '');
  });

  it('tells Ask a key is needed as soon as the project has none', async () => {
    const { vm } = await setup({ signedIn: true, hasLlmKey: false });
    assert.equal(modelNeed(vm.state), 'key');
    assert.equal(vm.state.open, false, 'nothing opens by itself');
  });

  it('tells Ask nothing once the project has a model', async () => {
    const { vm } = await setup({ signedIn: true, hasLlmKey: true });
    assert.equal(modelNeed(vm.state), '');
  });

  it('counts an unreadable status as signed in with a key, so nothing nags', async () => {
    const { vm } = await setup(() => Promise.reject(new Error('offline')));
    assert.deepEqual([vm.state.signedIn, modelNeed(vm.state)], [true, '']);
  });

  it('stops asking once the key is set elsewhere', async () => {
    let status: unknown = { signedIn: true, hasLlmKey: false };
    const { fake, vm } = await setup(() => status);
    status = { signedIn: true, hasLlmKey: true };
    fake.emit('onWsStatus', { connected: true });
    await settle();
    assert.equal(modelNeed(vm.state), '');
  });

  it('stops asking and sends the waiting question once, when the key is set elsewhere after the server asked for one', async () => {
    let status: unknown = { signedIn: true, hasLlmKey: false };
    const { fake, vm, resent } = await setup(() => status);
    vm.needed();
    status = { signedIn: true, hasLlmKey: true };
    fake.emit('onSettingsChanged', { type: 'settings_changed', scope: 'llm' });
    await settle();
    fake.emit('onSettingsChanged', { type: 'settings_changed', scope: 'llm' });
    await settle();
    assert.deepEqual([modelNeed(vm.state), resent.length], ['', 1]);
  });

  it('keeps a provider picked while the server was being read', async () => {
    const { vm } = await setup(ON_OPENAI);
    const entering = vm.enter();
    vm.choose('openrouter');
    await entering;
    assert.equal(vm.state.picked, 'openrouter');
  });

  it('takes the server at its word that a key is needed, whatever this browser last heard', async () => {
    const { vm } = await setup({ signedIn: true, hasLlmKey: true });
    vm.needed();
    assert.equal(modelNeed(vm.state), 'key');
    vm.awaitKey(false);
    assert.equal(modelNeed(vm.state), '', 'a new question starts clean');
  });

  it('sends a waiting question again once the key is saved, and only once', async () => {
    const { fake, vm, resent } = await setup({ signedIn: true, hasLlmKey: true }, { saveModelKey: { ok: true } });
    vm.needed();
    vm.setKey('sk-ant-1');
    await vm.save();
    assert.deepEqual(fake.called('saveModelKey')[0], [{ provider: '', model: '', key: 'sk-ant-1', baseUrl: '' }]);
    assert.equal(resent.length, 1);
    assert.deepEqual([vm.state.saved, vm.state.key, modelNeed(vm.state)], [true, '', '']);
    await vm.save();
    assert.equal(resent.length, 1);
  });

  it('sends one save at a time, so a second press of Save saves nothing twice', async () => {
    let finish = (_: unknown) => {};
    const slow = () => new Promise((resolve) => (finish = resolve));
    const { fake, vm } = await setup(ON_OPENAI, { saveModelKey: slow });
    const first = vm.save();
    assert.equal(vm.state.saving, true);
    await vm.save();
    finish({ ok: true });
    await first;
    assert.equal(fake.called('saveModelKey').length, 1);
    assert.deepEqual([vm.state.saving, vm.state.saved], [false, true]);
  });

  it('keeps the provider’s refusal through a re-read of the server, until a key is saved', async () => {
    const { vm } = await setup({ signedIn: true, hasLlmKey: true }, { saveModelKey: { ok: true } });
    vm.needed('Your AI provider refused the request (401).');
    await vm.enter();
    assert.equal(modelNeed(vm.state), 'refused');
    assert.equal(vm.state.refusal, 'Your AI provider refused the request (401).');
    await vm.save();
    assert.deepEqual([vm.state.refusal, modelNeed(vm.state)], ['', '']);
  });

  it('says why when the key is refused on save, and sends nothing again', async () => {
    const { vm, resent } = await setup({ signedIn: true, hasLlmKey: false }, { saveModelKey: { error: 'Bad key' } });
    vm.needed();
    vm.setKey('sk-bad');
    await vm.save();
    assert.deepEqual([vm.state.error, vm.state.key, vm.state.saved, resent.length], ['Bad key', 'sk-bad', false, 0]);
  });

  it('says why when saving fails outright', async () => {
    const { vm } = await setup(
      { signedIn: true, hasLlmKey: false },
      { saveModelKey: () => Promise.reject(new Error('Not connected to server')) },
    );
    await vm.save();
    assert.equal(vm.state.error, 'Not connected to server');
  });

  it('forgets a typed key when the Model tab is left, and never draws over one while it is in view', async () => {
    let status = ON_OPENAI;
    const { vm } = await setup(() => status);
    await vm.enter();
    vm.choose('openrouter');
    vm.setKey('sk-or-typed');
    status = { ...ON_OPENAI, model: 'gpt-4o-mini' };
    await vm.enter();
    assert.deepEqual([vm.state.picked, vm.state.key], ['openrouter', 'sk-or-typed']);
    vm.leave();
    assert.deepEqual([vm.state.open, vm.state.key], [false, '']);
  });

  it('opens on the provider and model the server runs on, not a default', async () => {
    const { vm } = await setup(ON_OPENAI);
    await vm.enter();
    assert.equal(vm.state.picked, 'openai');
    assert.equal(modelName(vm), 'GPT-4.1');
    assert.match(keyHint(vm.state.status, vm.entry).help, /saved key is kept/);
  });

  it('saves a model picked from the list without a key, on the provider it stays on', async () => {
    const { fake, vm } = await setup(ON_OPENAI, { saveModelKey: { ok: true } });
    await vm.enter();
    vm.picker.openList();
    vm.picker.search('gpt-4o');
    vm.picker.key('Enter');
    await vm.save();
    assert.deepEqual(fake.called('saveModelKey')[0], [
      { provider: 'openai', model: 'gpt-4o-mini', key: '', baseUrl: '' },
    ]);
  });

  it('offers a changed provider’s models on its default, and asks for its key', async () => {
    const { vm } = await setup(ON_OPENAI);
    await vm.enter();
    vm.choose('openrouter');
    assert.equal(vm.state.picked, 'openrouter');
    assert.equal(modelName(vm), 'Claude Sonnet 5');
    assert.equal(keyHint(vm.state.status, vm.entry).placeholder, 'sk-or-...');
  });

  it('keeps the model chosen when the picked provider’s chip is pressed again', async () => {
    const { vm } = await setup(ON_OPENAI);
    await vm.enter();
    vm.choose('openai');
    assert.equal(vm.picker.state.value, 'gpt-4.1');
  });

  it('shows a model the list does not have as a custom id', async () => {
    const { vm } = await setup({ ...ON_OPENAI, model: 'ft:gpt-4.1:acme' });
    await vm.enter();
    const { name, detail } = triggerText(vm.picker.state.models, vm.picker.state.value);
    assert.deepEqual([name, detail], ['ft:gpt-4.1:acme', 'Custom model id']);
  });

  it('follows a change made in the console while the tab is not in view', async () => {
    let status = ON_OPENAI;
    const { fake, vm } = await setup(() => status);
    status = { ...ON_OPENAI, model: 'gpt-4o-mini' };
    fake.emit('onSettingsChanged', { type: 'settings_changed', scope: 'llm' });
    await settle();
    await vm.enter();
    assert.equal(modelName(vm), 'GPT-4o mini');
  });

  it('leaves the form alone when the console changes it while the person is editing', async () => {
    let status = ON_OPENAI;
    const { fake, vm } = await setup(() => status);
    await vm.enter();
    vm.choose('openrouter');
    status = { ...ON_OPENAI, model: 'gpt-4o-mini' };
    fake.emit('onSettingsChanged', {});
    await settle();
    assert.equal(vm.state.picked, 'openrouter');
  });

  it('opens the picked provider’s key page in a new tab', async () => {
    const { fake, vm } = await setup(ON_OPENAI);
    await vm.enter();
    vm.getKey();
    assert.deepEqual(fake.called('newTab'), [['https://platform.openai.com/api-keys']]);
  });

  it('signing in with ChatGPT waits for the browser, then says it is saved and asks the waiting question again', async () => {
    const chatgpt = { id: 'chatgpt', label: 'ChatGPT plan', signIn: true, model: 'gpt-6.1-sol', models: [] };
    let status: unknown = { signedIn: true, hasLlmKey: false, provider: '', model: '', catalog: [chatgpt] };
    const { fake, vm, resent } = await setup(() => status, { signInChatgpt: { ok: true } });
    vm.needed();
    vm.choose('chatgpt');
    await vm.signInWithProvider();
    assert.equal(fake.called('signInChatgpt').length, 1);
    assert.equal(vm.state.signingIn, true);
    status = { signedIn: true, hasLlmKey: true, provider: 'chatgpt', model: 'gpt-6.1-sol', catalog: [chatgpt] };
    fake.emit('onSettingsChanged', { type: 'settings_changed', scope: 'llm' });
    await settle();
    assert.deepEqual([vm.state.saved, vm.state.signingIn, resent.length], [true, false, 1]);
  });

  it('says why when sign-in cannot start', async () => {
    const refusal = { error: 'Sign in with ChatGPT is for self-hosted Oya only' };
    const { vm } = await setup(ON_OPENAI, { signInChatgpt: refusal });
    await vm.signInWithProvider();
    assert.deepEqual([vm.state.error, vm.state.signingIn], [refusal.error, false]);
  });

  it('sends a question that waited for sign-in once, when the browser is signed in with a model', async () => {
    const status = { signedIn: false, hasLlmKey: true };
    const { fake, vm, resent } = await setup(() => status);
    vm.waitForSignIn();
    status.signedIn = true;
    fake.emit('onWsStatus', { connected: true });
    await settle();
    fake.emit('onWsStatus', { connected: true });
    await settle();
    assert.equal(resent.length, 1);
  });

  it('keeps a question waiting while it cannot tell whether the browser is signed in', async () => {
    const { fake, vm, resent } = await setup(() => ({ signedIn: true, error: 'Could not load model settings.' }));
    vm.waitForSignIn();
    fake.emit('onWsStatus', { connected: true });
    await settle();
    assert.equal(resent.length, 0);
  });

  it('asks for a model after sign-in when the project has none, and sends the question once one is saved', async () => {
    const status = { ...ON_OPENAI, signedIn: false, hasLlmKey: false };
    const { fake, vm, resent } = await setup(() => status, { saveModelKey: {} });
    vm.waitForSignIn();
    status.signedIn = true;
    fake.emit('onWsStatus', { connected: true });
    await settle();
    assert.equal(modelNeed(vm.state), 'key');
    assert.equal(resent.length, 0);
    vm.setKey('sk-test');
    await vm.save();
    assert.equal(resent.length, 1);
  });
});
