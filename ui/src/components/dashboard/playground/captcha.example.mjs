/** Verify a single submission on Google's public reCAPTCHA demo with the Oya SDK. */
const demoUrl = 'https://www.google.com/recaptcha/api2/demo';
const demoChanged = 'The demo page changed. The run stopped.';
const demoUnconfirmed = 'Couldn’t confirm Google’s response. Try again.';
const demoUnsolved = 'Couldn’t solve the CAPTCHA. Check your remaining solves or solver settings.';

/** Never pass SDK diagnostics, form values or the solver response through to Output. */
async function demoRequest(signal, send, message = demoUnconfirmed) {
  signal.throwIfAborted();
  try {
    const value = await send();
    signal.throwIfAborted();
    return value;
  } catch {
    signal.throwIfAborted();
    throw Error(message);
  }
}

/** Only the tab opened for this demo may supply a control or verdict. */
async function checkDemoTab({ browser, signal, id }) {
  const tabs = await demoRequest(signal, () => browser.tabs());
  const active = tabs.filter((tab) => tab.active);
  if (!id || active.length !== 1 || String(active[0].id) !== String(id) || active[0].url !== demoUrl)
    throw Error(demoChanged);
}

/** Check the document and its active tab again after every read, including after the solve. */
async function demoView(run) {
  await checkDemoTab(run);
  const view = await demoRequest(run.signal, () => run.browser.analyze({ format: 'markdown' }));
  if ((view.url || view.facts?.url) !== demoUrl || (view.facts?.url && view.facts.url !== demoUrl))
    throw Error(demoChanged);
  await checkDemoTab(run);
  return view;
}

/** Same-origin frames can have low element IDs. Require the corresponding form row too. */
function demoSubmitRow(view, id) {
  const rows = (view.blocks ?? []).filter((block) => block.id === id);
  return rows.length === 1 && rows[0].region === 'form' && rows[0].kind === 'button' && rows[0].text === 'Submit';
}

/** Locate a single visible submit button on the demo form, excluding embedded frames. */
async function demoButton(run) {
  const view = await demoView(run);
  if (demoAccepted(view)) throw Error(demoChanged);
  const buttons = view.elements.filter(
    (e) => e.domId === 'recaptcha-demo-submit' && Number.isInteger(e.id) && e.id >= 0 && e.id < run.limits.frameStart,
  );
  if (buttons.length !== 1 || buttons[0].type !== 'button' || !buttons[0].visible || buttons[0].disabled)
    throw Error(demoChanged);
  if (!demoSubmitRow(view, buttons[0].id)) throw Error(demoChanged);
  return buttons[0].id;
}

/** A solver response only permits submission. It cannot confirm acceptance. */
async function submitDemo(run) {
  const { browser, signal, log } = run;
  await demoButton(run);
  log('Solving the demo CAPTCHA…');
  const result = await demoRequest(signal, () => browser.solveCaptcha(), demoUnsolved);
  if (result?.present === false) throw Error('Google’s demo didn’t show a CAPTCHA. Try again.');
  if (result?.present !== true || result.solved !== true) throw Error(demoUnsolved);
  const button = await demoButton(run);
  await demoRequest(signal, () => browser.click(button));
}

/** Only a verdict printed by the main document can confirm this submission. */
function demoAccepted(view) {
  const blocks = (view.blocks ?? []).filter((b) => b.region !== 'iframe' && ['item', 'text'].includes(b.kind));
  const rejected = /^(?:Please verify that you are not a robot\.|Verification failed\b)/i;
  if (blocks.some((b) => rejected.test(b.text?.trim()))) throw Error('Google rejected the CAPTCHA response.');
  return blocks.some((b) => b.kind === 'text' && b.text?.trim() === 'Verification Success... Hooray!');
}

/** Poll only by reading. A delayed response must never trigger a second submission. */
async function confirmDemo(run) {
  const { attempts, intervalMs } = run.limits;
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (attempt) await new Promise((resolve) => setTimeout(resolve, intervalMs));
    if (demoAccepted(await demoView(run))) return;
  }
  throw Error(demoUnconfirmed);
}

/** Run the same fixed-site example in the playground and in the copied Node file. */
export async function verifyCaptchaDemo(browser, signal, log, limits) {
  const id = await demoRequest(signal, () => browser.openTab(demoUrl));
  const run = { browser, signal, id, limits, log };
  await submitDemo(run);
  log('Waiting for Google to confirm…');
  await confirmDemo(run);
  signal.throwIfAborted();
  log('Google accepted the demo submission.');
}
