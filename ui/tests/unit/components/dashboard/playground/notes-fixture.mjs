/** The same in-memory Notes portal and SDK transport drive the UI test and the exported Node file. */
/** @param {(event: string) => void} observe Record non-sensitive lifecycle and site actions. */
export function notesFixture(mode, observe) {
  const site = 'https://practice.expandtesting.com/notes/app';
  let profile,
    profileName,
    browser,
    count = 0,
    route,
    signed,
    dialog,
    login,
    title,
    description,
    checked,
    deleted;
  const inputs = {};
  let controls = [];

  /** Keep state in the fake site, separate from the browser and its profile. */
  function inspect() {
    let text = [];
    const values = { 'search-input': inputs['search-input'], 'user-email': mode === 'wrong' ? 'someone-else' : login };
    if (route === '/register') {
      controls = ['email', 'name', 'password', 'confirmPassword', 'register-submit'];
      if (login) text = ['User account created successfully'];
    } else if (route === '/login') {
      controls = ['password'];
      text = [deleted ? 'Your account has been deleted.' : 'Login'];
    } else if (dialog === 'note') {
      controls = ['note-title', 'note-description', 'note-submit'];
    } else if (dialog === 'delete' || dialog === 'account') {
      controls = ['note-delete-confirm'];
      text = [dialog === 'account' ? 'Do you really want to delete your account?' : title];
    } else if (signed && route === '/profile') {
      controls = ['user-email', 'delete-account'];
    } else if (signed) {
      controls = ['logout', 'add-new-note', 'search-input', 'search-btn'];
      if (route === '/no-logout') controls.shift();
      if (title) controls.push('note-edit', 'note-delete', 'toggle-note-switch');
      text = title ? [title, description] : ["You don't have any notes"];
      if (checked) text.push('You have completed all notes');
    } else throw Error('Not signed in');
    const elements = controls.map((testId, id) => ({ id, testId, value: values[testId], checked, visible: true }));
    return { url: site + route, elements, blocks: text.map((text) => ({ text })) };
  }

  /** The underlying user data must survive two separate authenticated sessions. */
  function click(name) {
    observe(name);
    if (name === 'register-submit') login = inputs.email;
    if (name === 'add-new-note' || name === 'note-edit') dialog = 'note';
    if (name === 'note-submit') {
      title = inputs['note-title'];
      description = inputs['note-description'];
      dialog = '';
    }
    if (name === 'logout') {
      if (mode === 'hidden-logout') return (route = '/no-logout');
      signed = false;
      route = '/login';
    }
    if (name === 'toggle-note-switch') checked = true;
    if (name === 'search-btn') route = '/search';
    if (name === 'note-delete') dialog = 'delete';
    if (name === 'delete-account') dialog = 'account';
    if (name === 'note-delete-confirm' && dialog === 'account') {
      deleted = true;
      signed = false;
      route = '/login';
    }
    if (name === 'note-delete-confirm') {
      title = '';
      dialog = '';
    }
  }

  /** The SDK controls the original tab. The submit run takes ownership of the other one. */
  function command({ action, params }) {
    if (action === 'navigate') {
      route = params.url.slice(site.length);
      dialog = '';
    } else if (action === 'analyze') return inspect();
    else if (action === 'type') inputs[controls[params.element_id]] = params.text;
    else if (action === 'click') click(controls[params.element_id]);
    else if (action !== 'scroll') throw Error('Unexpected browser command');
    return {};
  }

  /** Reject any login attempt which would only verify the public form, or reuse stale credentials. */
  function submit(body) {
    const { steps } = body.playbook;
    if (signed || route !== '/login' || body.autoHeal || steps[0].url !== site + '/login') throw Error('Wrong login');
    if (!steps.some((s) => s.selector === '[data-testid="add-new-note"]')) throw Error('Public form alone');
    if (steps.some((s) => s.action === 'type')) throw Error('Typed login');
    signed = true;
    return { id: 'job' };
  }

  /** Mimic the real endpoints without a network connection or a project credential. */
  return async (url, init) => {
    init.signal?.throwIfAborted();
    const path = new URL(url).pathname;
    const body = JSON.parse(init.body || '{}');
    if (path === '/api/personas' && init.method === 'POST') {
      profile = 'p' + ++count;
      profileName = body.name;
      observe('created ' + profile);
      return Response.json({ id: profile });
    }
    if (path === '/api/personas/' + profile) {
      if (init.method === 'DELETE') {
        observe('removed ' + profile);
        if (mode === 'profile') throw Error('private');
      }
      return Response.json({
        id: profile,
        name: profileName,
        login: { cookies: mode === 'dirty' ? 1 : 0 },
        sites: { credentials: [] },
      });
    }
    if (path.endsWith('/credentials')) {
      if (body.username !== login || body.password !== inputs.password || body.domain !== 'practice.expandtesting.com')
        throw Error('Wrong credentials');
      observe('stored ' + profile);
      return Response.json({});
    }
    if (path === '/api/browsers/start' && body.profile === profile && body.provider === 'oya-cloud') {
      if (mode === 'refused') return Response.json({ error: 'Quota exceeded' }, { status: 429 });
      signed = false;
      browser = { id: 'b' + count, persona: profile, status: 'ready', provider: 'oya-cloud' };
      observe('started ' + profile);
      return Response.json(browser);
    }
    if (path.endsWith('/stop')) {
      observe('stopped ' + profile);
      return Response.json({ ok: true, sandboxRemoved: true });
    }
    if (path === '/api/browsers/' + browser.id) return Response.json(browser);
    if (path.endsWith('/command')) {
      const data = command(body);
      if (mode === 'lost-click' && body.action === 'click' && route === '/login')
        return Response.json({ ok: false, error: 'Execution context was destroyed during native evaluation' });
      return Response.json({ ok: true, data });
    }
    if (path.endsWith('/runs')) return Response.json(submit(body));
    if (path.endsWith('/job')) return Response.json({ status: 'succeeded', result: {} });
    throw Error('Unexpected request');
  };
}
