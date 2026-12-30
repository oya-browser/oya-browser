/** Native Oya SDK actions on the live Expand Testing Notes practice app. */
const viewMs = 15_000;
const refreshMs = 400;
const scrollStep = 460;
const frameIds = 100_000;
/** Navigation can replace an embedded document while Oya is reading it. */
const detached = /frame was disposed|context was destroyed|main-frame navigation failed/i;

/** Require an unambiguous top-level control. Ignore controls in embedded ads. */
function control(view, name) {
  const matches = view.elements.filter((e) => e.id < frameIds && (e.testId === name || e.domId === name));
  if (matches.length === 1) return matches[0];
}

/** A title alone might be a search term. Require the matching card and its description. */
function noteMatches(view, title, description) {
  return view.lines.includes(title) && view.lines.includes(description) && !!control(view, 'note-edit');
}

/** Keep site-specific controls and signed-in checks in one place. */
class NotesPage {
  /** Use one browser and one synthetic account throughout this phase. */
  constructor(browser, site, account) {
    this.browser = browser;
    this.site = site;
    this.account = account;
  }

  /** Read afresh before every action. Refuse redirects away from the expected site. */
  async read() {
    const view = await this.browser.analyze({ format: 'markdown' });
    const url = new URL(view.url || view.facts?.url || (await this.browser.url()));
    if (url.origin + url.pathname !== this.site && !(url.origin + url.pathname).startsWith(this.site + '/'))
      throw Error('Unexpected site.');
    const lines = view.blocks.map((b) => b.text?.trim()).filter(Boolean);
    return { ...view, path: url.pathname, lines, text: lines.join('\n') };
  }

  /** Poll only reads. Never repeat a submitted form on an uncertain result. */
  async until(matches) {
    const end = Date.now() + viewMs;
    do {
      const view = await this.read().catch((error) => {
        if (!detached.test(error.message)) throw error;
      });
      if (view && matches(view)) return view;
      await new Promise((resolve) => setTimeout(resolve, refreshMs));
    } while (Date.now() < end);
    throw Error('Expected page state was not confirmed.');
  }

  /** A navigation can interrupt a click after dispatch. Let the next required screen prove its result. */
  async click(id) {
    try {
      await this.browser.click(id);
    } catch (error) {
      if (!detached.test(error.message)) throw error;
    }
  }

  /** Use the control from the most recent analysis after a layout change. */
  async act(name, value) {
    const view = await this.until((v) => control(v, name));
    const field = control(view, name);
    if (value === undefined) await this.click(field.id);
    else await this.browser.type(field.id, value);
  }

  /** Synthetic credentials go only into the test site's registration form. */
  async fillRegistration() {
    await this.browser.goto(this.site + '/register');
    await this.until((v) => v.path.endsWith('/register') && control(v, 'confirmPassword'));
    await this.act('email', this.account.username);
    await this.act('name', 'Oya QA');
    await this.act('password', this.account.password);
    await this.act('confirmPassword', this.account.password);
  }

  /** An explicit creation alert distinguishes success from a duplicate registration. */
  async register() {
    await this.act('register-submit');
    await this.until((v) => /account (?:was )?created successfully|successfully registered/i.test(v.text));
  }

  /** A pre-existing session must never count as a saved login. */
  async signedOut() {
    await this.browser.goto(this.site + '/login');
    await this.until((v) => v.path.endsWith('/login') && control(v, 'password') && !control(v, 'logout'));
  }

  /** The playbook owns its login tab. Check the resulting session in our own tab. */
  async dashboard() {
    await this.owner();
    await this.browser.goto(this.site);
    await this.home();
  }

  /** Both the sign-out button and the private note controls must be present. */
  async home() {
    await this.until((v) => control(v, 'logout') && control(v, 'add-new-note'));
  }

  /** A profile email must match the account just registered, even during error cleanup. */
  async owner() {
    await this.browser.goto(this.site + '/profile');
    const view = await this.until((v) => v.path.endsWith('/profile') && control(v, 'user-email'));
    if (control(view, 'user-email').value !== this.account.username) throw Error('Unexpected account.');
  }

  /** Confirm an empty account before creating exactly one test note. */
  create = async () => {
    await this.empty();
    await this.act('add-new-note');
    await this.act('note-title', this.account.title);
    await this.act('note-description', this.account.original);
    await this.act('note-submit');
    await this.original();
  };

  /** Confirm that the Notes site returned to a signed-out screen. */
  logout = async () => {
    await this.act('logout');
    await this.until(
      (v) =>
        !control(v, 'logout') &&
        !control(v, 'add-new-note') &&
        !control(v, 'note-edit') &&
        (control(v, 'open-register-view') || (v.path.endsWith('/login') && control(v, 'password'))),
    );
  };

  /** Check the full body, not just a control that exists on every dashboard. */
  original = () => this.until((v) => noteMatches(v, this.account.title, this.account.original));

  /** Save the changed body without touching the title. */
  edit = async () => {
    await this.act('note-edit');
    await this.act('note-description', this.account.edited);
    await this.act('note-submit');
    await this.until((v) => noteMatches(v, this.account.title, this.account.edited));
  };

  /** Verify the note and its own check mark together. */
  completed = (view) =>
    noteMatches(view, this.account.title, this.account.edited) && control(view, 'toggle-note-switch')?.checked;

  /** Bring the card above the site's bottom banner and wait for its saved completion count. */
  complete = async () => {
    await this.browser.scroll('down', scrollStep);
    await this.act('toggle-note-switch');
    await this.until((v) => this.completed(v) && v.text.includes('You have completed all notes'));
    await this.browser.goto(this.site);
    await this.until(this.completed);
  };

  /** Match the submitted query and the completed result. */
  search = async () => {
    await this.act('search-input', this.account.title);
    await this.act('search-btn');
    await this.until(
      (v) =>
        v.path.endsWith('/search') && this.completed(v) && control(v, 'search-input')?.value === this.account.title,
    );
  };

  /** A cleared filter on the dashboard must still show zero notes. */
  empty = () =>
    this.until((v) => control(v, 'logout') && !control(v, 'note-edit') && /don't have any notes/i.test(v.text));

  /** Delete only the unique result and verify absence on the unfiltered dashboard. */
  removeNote = async () => {
    await this.act('note-delete');
    const dialog = await this.until((v) => v.lines.includes(this.account.title) && control(v, 'note-delete-confirm'));
    await this.click(control(dialog, 'note-delete-confirm').id);
    await this.until((v) => !control(v, 'note-edit') && !control(v, 'note-delete-confirm'));
    await this.browser.goto(this.site);
    await this.empty();
  };

  /** Check ownership immediately before opening the account-specific confirmation. */
  async removeAccount(confirm) {
    await this.owner();
    await this.browser.scroll('down', scrollStep);
    const view = await this.until(
      (v) => control(v, 'delete-account') && control(v, 'user-email')?.value === this.account.username,
    );
    await this.click(control(view, 'delete-account').id);
    const dialog = await this.until(
      (v) => v.path.endsWith('/profile') && /delete your account/i.test(v.text) && control(v, 'note-delete-confirm'),
    );
    confirm();
    await this.click(control(dialog, 'note-delete-confirm').id);
    await this.until((v) => v.path.endsWith('/login') && /your account has been deleted/i.test(v.text));
  }
}

/** A fresh page helper follows each newly attached SDK browser. */
export function notesPage(browser, site, account) {
  return new NotesPage(browser, site, account);
}
