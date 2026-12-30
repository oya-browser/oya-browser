/** Run the same live Notes example from Play and the copied Node file. All account data is disposable. */
const notesSite = 'https://practice.expandtesting.com/notes/app';
const notesDomain = new URL(notesSite).hostname;
const cleanupMs = 30_000;
const loginMs = 45_000;
const pollMs = 500;
const addressLength = 12;
const passwordLength = 16;
const titleLength = 8;
/** Check authenticated controls inside the playbook's tab, which belongs to that run. */
const loginSteps = [
  { action: 'navigate', url: notesSite + '/login' },
  { action: 'wait', selector: '[data-testid="add-new-note"]' },
  { action: 'wait', selector: '[data-testid="logout"]' },
];

/** Each invocation owns one account. Neither its login nor any SDK response goes to Output. */
function temporaryAccount() {
  const tag = crypto.randomUUID().slice(0, addressLength);
  return {
    username: 'oya.' + tag + '@example.com',
    password: 'Q7p!' + crypto.randomUUID().slice(0, passwordLength),
    domain: notesDomain,
    title: 'Oya Cloud check ' + tag.slice(0, titleLength),
    original: 'Check that this note survives a fresh login.',
    edited: 'Verified the saved login and updated this note.',
  };
}

/** Never save credentials on a reused identity, including a project's default. */
async function prepare(sdk, profile, account) {
  const info = await sdk.personas.get(profile);
  if (info.id !== profile || info.isDefault || info.login.cookies !== 0 || info.sites.credentials.length)
    throw Error('Expected an empty profile.');
  if (account) {
    const { domain, username, password } = account;
    await sdk.personas.setCredentials(profile, { domain, username, password });
  }
}

/** Reattach only to the new cloud browser running this particular temporary profile. */
async function attach(run, sdk) {
  const browser = await sdk.browser.get(run.id);
  if (browser.provider !== 'oya-cloud' || browser.persona !== run.profile || browser.id !== run.id)
    throw Error('Unexpected cloud browser.');
  return run.page(browser, notesSite, run.account);
}

/** Oya's login checkpoint runs in a separate tab. A finished playbook alone does not prove sign-in. */
async function signIn(run) {
  const controller = new AbortController();
  const signal = AbortSignal.any([run.signal, controller.signal, AbortSignal.timeout(loginMs)]);
  const page = await attach(run, run.client(signal));
  await page.signedOut();
  const options = { autoHeal: false, pollMs, onHumanAttention: () => controller.abort() };
  const job = await page.browser.submit({ playbook: { steps: loginSteps, defaults: {}, secrets: [] } }, options);
  await job.done;
  await page.dashboard();
}

/** Set the failure label before a call and publish its result only after the site confirms it. */
async function check(run, label, success, action) {
  run.step = label;
  run.signal.throwIfAborted();
  await action();
  run.log(success);
}

/** Register once. A lost response cannot justify a second submission or a guessed deletion. */
async function register(run, page) {
  await page.fillRegistration();
  run.submitted = true;
  await page.register();
  run.registered = true;
}

/** Prove the first authenticated write and the return to a signed-out state. */
async function createNote(run, page) {
  await check(run, 'First sign-in', 'Signed in with a saved login and no starting cookies.', () => signIn(run));
  await check(run, 'Create note', 'Created the note.', page.create);
  await check(run, 'Sign out', 'Signed out.', page.logout);
}

/** The second browser has to read the exact first note before editing anything. */
async function recoverNote(run, page) {
  await check(run, 'Second sign-in', 'Signed in again on another empty profile.', () => signIn(run));
  await check(run, 'Recover note', 'Found the original note after signing in again.', page.original);
  await check(run, 'Edit note', 'Saved the edited note.', page.edit);
  await check(run, 'Complete note', 'Verified the edit and completed status after reload.', page.complete);
  await check(run, 'Search', 'Found the completed note by title.', page.search);
  await check(run, 'Delete note', 'Deleted the note and verified an empty dashboard.', page.removeNote);
  await check(run, 'Delete account', 'Verified ownership and deleted the temporary account.', () =>
    removeAccount(run, page),
  );
}

/** The account can be removed only when the profile shows the exact generated email. */
async function removeAccount(run, page) {
  await page.removeAccount(() => {
    run.deleting = true;
  });
  run.removed = true;
}

/** Cleanup can outlive a cancelled task, but it never starts another browser or repeats a delete. */
async function cleanupAccount(run) {
  if (!run.registered || run.removed || run.deleting || !run.id) return;
  const sdk = run.client(AbortSignal.timeout(cleanupMs));
  const page = await attach(run, sdk);
  await removeAccount(run, page);
  run.log('Verified ownership and deleted the temporary account during cleanup.');
}

/** Stop the owned browser before releasing its profile. Never discard the profile while stop is uncertain. */
async function release(run) {
  let released;
  try {
    released = await run.close();
  } catch {
    run.log('Could not confirm browser and profile cleanup.');
    throw Error('Browser cleanup failed.');
  }
  if (!released && run.profile) await run.client(AbortSignal.timeout(cleanupMs)).personas.remove(run.profile);
  run.profile = undefined;
  run.id = undefined;
}

/** A missing creation reply cannot justify guessing which profile to remove. */
async function createProfile(run, nonce) {
  const sdk = run.client(AbortSignal.timeout(cleanupMs));
  try {
    const profile = await sdk.personas.create({ name: 'Notes ' + nonce, prefs: { locale: 'en-US' } });
    if (!profile.id || profile.isDefault) throw Error('Expected a temporary profile.');
    return profile.id;
  } catch {
    run.log('Could not confirm temporary profile creation. Check Device profiles.');
    throw Error('Profile creation unconfirmed.');
  }
}

/** Wait for profile creation even on Stop, so a late reply can still be cleaned up. */
async function startPhase(run, login) {
  run.signal.throwIfAborted();
  const nonce = crypto.randomUUID();
  run.profile = await createProfile(run, nonce);
  run.track?.(run.profile, nonce);
  await prepare(run.client(run.signal), run.profile, login ? run.account : undefined);
  run.signal.throwIfAborted();
  run.id = await run.open(run.profile, nonce);
  return attach(run, run.client(run.signal));
}

/** A fresh browser for each phase prevents cookies from silently satisfying either login check. */
async function phase(run, action) {
  run.step = 'Start temporary browser';
  const page = await startPhase(run, action !== register);
  if (action === register)
    await check(run, 'Register', 'Created a temporary Notes account.', () => register(run, page));
  else await action(run, page);
  run.step = 'Close temporary browser';
  await release(run);
}

/** Preserve verified progress and report each resource for which we have no confirmation. */
async function interrupted(run) {
  run.log(run.step + (run.signal.aborted ? ' interrupted. Cleaning up…' : ' failed. Cleaning up…'));
  await cleanupAccount(run).catch(() => {});
  if (run.submitted && !run.removed) run.log('Could not confirm temporary account removal.');
  await release(run).catch(() => {});
  if (run.profile) run.log('Could not confirm temporary profile removal.');
}

/** Credentials stay in this invocation and the two temporary profiles used for automatic sign-in. */
export async function savedLogin(host) {
  const run = { ...host, account: temporaryAccount() };
  try {
    await phase(run, register);
    await phase(run, createNote);
    await phase(run, recoverNote);
    run.log('Closed all three browsers and removed their temporary profiles.');
  } catch {
    await interrupted(run);
    throw Error(run.step + ' did not finish. Check Output before trying again.');
  }
}
