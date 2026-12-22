/**
 * The start page's words and the examples a person can watch run.
 */

/** What every example ends with, as the server's showcase does: a sign-in or bot check ends the run instead of being worked around. */
const STOP = ' Stop at any sign-in or verification request.';

/**
 * The examples a person can watch run: a name, one line on what it does, its picture, and the task sent.
 * They are the console Showcase's examples: the web ones carry their task, copied from the server's
 * (server/src/modules/demos/showcase.ts) because the browser cannot import from it, and the prior
 * authorization ones name the training portal the server builds a fictional case for. Each says which
 * chip it sits under. Prior authorization leads, because that is the work Oya is shown for, and the portal
 * that finishes soonest is first: a first run that fails teaches a new person that Oya does not work.
 */
export const EXAMPLES = [
  {
    // Not a typed task: the server builds it from a fictional case, so it is started there, for people signed in with Oya.
    name: 'Carelon',
    detail: 'Requests a sinus CT for a fictional member.',
    poster: './showcase/carelon.webp',
    category: 'prior-auth',
    showcase: 'carelon',
  },
  {
    name: 'RadMD',
    detail: 'Submits a fictional knee MRI request.',
    poster: './showcase/radmd.webp',
    category: 'prior-auth',
    showcase: 'radmd',
  },
  {
    name: 'Availity',
    detail: 'Submits a fictional outpatient imaging request.',
    poster: './showcase/availity.webp',
    category: 'prior-auth',
    showcase: 'availity',
  },
  {
    name: 'Read a page title',
    detail: 'Opens the Oya documentation and reads its title.',
    poster: './showcase/docs.webp',
    category: 'web',
    task: 'Open https://oyabrowser.com/docs and report the title of that page.' + STOP,
  },
  {
    name: 'Amazon product search',
    detail: 'Finds a stainless steel water bottle and its price.',
    poster: './showcase/amazon.webp',
    category: 'web',
    task:
      'Open https://www.amazon.com, find a stainless steel water bottle and report its name, price and product link.' +
      STOP,
  },
] as const;

/** The chip that shows every example; the page arrives on it so no example is hidden at first. */
export const ALL = 'all';

/** The chips over the examples, in order: one choice at a time, and each has at least one example under it. */
export const CHIPS = [
  { id: ALL, label: 'All' },
  { id: 'prior-auth', label: 'Prior auth' },
  { id: 'web', label: 'Web' },
] as const;

/** The size an example's picture is drawn at, reserved so the list does not jump when it loads. */
export const POSTER = { width: 104, height: 64 } as const;

/** What the start page says. */
export const TEXT = {
  title: 'See it live',
  sub: 'Pick an example and watch Oya do it in this window. Or ask for your own.',
  input: 'A task for Oya',
  placeholder: 'Ask Oya to do something',
  go: 'Start the task',
  examples: 'Examples to watch',
  filter: 'Filter examples',
  live: 'See it live',
  starting: 'Starting the example…',
  addKey: 'Add your own key',
  signIn: 'Continue with Oya',
  running: 'Oya is running the example…',
  finished: 'The example finished.',
  failed: 'The example did not finish.',
  busy: 'Oya is already working on a task. Try again when it finishes.',
} as const;

/** What an incognito window's start page says instead: what is and is not kept, and that it is not a new identity. */
export const INCOGNITO_TEXT = {
  title: 'Incognito',
  kept: "Incognito pages aren't saved to history, and their cookies and site data are deleted when you close every incognito window. Nothing else is kept either: downloads and bookmarks aren't available in incognito.",
  identity:
    "This isn't a different identity. Sites see the same device and network as this profile, and signing in still tells them who you are. Oya's agents can't see or use this window.",
} as const;

/** How often a started example is asked how it is going, and for how long (ten minutes) before the page stops asking. */
export const SHOWCASE = { pollMs: 2000, polls: 300 } as const;

/** The key that starts a task (Shift with it is a new line). */
export const SUBMIT_KEY = 'Enter';

/** The class that plays the page's arrival. */
export const ARRIVING = 'arriving';
