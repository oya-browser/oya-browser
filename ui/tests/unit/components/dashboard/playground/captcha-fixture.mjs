/** In-memory Oya transport for the hosted and copied Google demo. No network or real solves. */
export function captchaFixture(mode, observe) {
  const url = 'https://www.google.com/recaptcha/api2/demo';
  const browser = { id: 'cloud', provider: 'oya-cloud', persona: 'own', status: 'ready' };
  let solved = false;
  let submitted = false;
  let reads = 0;
  let idempotencyKey;

  /** Simulate a stale form, a verdict from a frame, or an explicit main-page verdict. */
  function page() {
    const id = solved ? 7 : 3;
    const button = { id, domId: 'recaptcha-demo-submit', type: 'button', visible: true };
    const success = { text: 'Verification Success... Hooray!', region: '', kind: 'text' };
    const elements = [button];
    const blocks = [];
    if (mode === 'stale') blocks.push(success);
    if (mode === 'duplicate') elements.push({ ...button, id: 5 });
    if (mode === 'frame') button.id += 100_000;
    const frame = mode === 'same-origin-frame' || (mode === 'late-frame' && solved);
    if (mode !== 'missing-row')
      blocks.push({ id: button.id, kind: 'button', region: frame ? 'iframe' : 'form', text: 'Submit' });
    if (mode === 'disabled') button.disabled = true;
    if (mode === 'different-document' && solved) return { url: url + '?changed', elements, blocks };
    if (submitted) {
      reads++;
      if (mode === 'rejected')
        blocks.push({ kind: 'item', region: 'form', text: 'Please verify that you are not a robot.' });
      else if (mode === 'timeout' || reads === 1) blocks.push({ ...success, region: 'iframe' });
      else blocks.push(success);
      observe('read');
    }
    return { facts: { url }, elements, blocks };
  }

  /** The active tab can change even while its URL stays exactly the same. */
  function command({ action, params }) {
    if (action === 'open_tab' && params.url === url) return { tab_id: '1' };
    if (action === 'list_tabs') {
      const redirect = mode === 'redirect' && solved;
      const id = mode === 'switch' && solved ? 2 : 1;
      return { tabs: [{ id, active: true, url: redirect ? 'https://example.test/' : url }] };
    }
    if (action === 'analyze') return page();
    if (action !== 'click') throw Error('Unexpected command');
    observe('click ' + params.element_id);
    submitted = true;
    if (mode === 'lost-click') throw Error('private');
    return {};
  }

  /** Cancellation can arrive while the solver is finishing, even if the server still replies. */
  function solve(signal) {
    solved = true;
    observe('solve');
    if (signal.aborted) observe('aborted');
    if (mode === 'unavailable') throw Error('private');
    const answer = { present: mode !== 'missing', solved: mode !== 'failed', error: 'private', sitekey: 'private' };
    return Response.json(answer);
  }

  /** Use the installed SDK's request and response shapes, including independent browser cleanup. */
  return async (url, init) => {
    init.signal?.throwIfAborted();
    const path = new URL(url).pathname;
    if (path === '/api/personas') return Response.json({ personas: [{ id: 'own', name: 'SDK Playground' }] });
    if (mode === 'retry-refusal' && path === '/api/browsers/start') {
      observe('attempt');
      if (idempotencyKey) return Response.json({ error: 'Too many browsers' }, { status: 429 });
      idempotencyKey = new Headers(init.headers).get('Idempotency-Key');
      throw Error('Lost launch reply.');
    }
    if (
      path === '/api/browsers/start' &&
      ['late-start', 'late-refusal', 'lost-launch', 'unknown-launch'].includes(mode)
    ) {
      observe('starting');
      idempotencyKey = new Headers(init.headers).get('Idempotency-Key');
      if (mode === 'late-refusal') return Response.json({ error: 'Too many browsers' }, { status: 429 });
      if (mode !== 'late-start') throw Error('Lost launch reply.');
    }
    if (path === '/api/control/sessions') {
      observe('lookup');
      const unrelated = { ...browser, id: 'other', persona: 'different', idempotencyKey };
      return Response.json(mode === 'unknown-launch' ? [unrelated] : [unrelated, { ...browser, idempotencyKey }]);
    }
    if (path === '/api/browsers/start' || path === '/api/browsers/cloud') return Response.json(browser);
    if (path === '/api/browsers/cloud/captcha') return solve(init.signal);
    if (path === '/api/browsers/cloud/command')
      return Response.json({ ok: true, data: command(JSON.parse(init.body)) });
    if (path !== '/api/control/sessions/cloud/stop') throw Error('Unexpected request');
    observe('closed');
    return Response.json({ ok: true, sandboxRemoved: true });
  };
}
