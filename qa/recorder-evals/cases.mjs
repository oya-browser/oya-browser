/**
 * What the person does in each case. `start` opens before recording begins; `act` is what they then do. `proof` is
 * read off the page when they finish and again after the replay: the two must match, whatever the run said.
 * `want.note` is what the recording must say, `want.without` what no step may hold. `want.typed` the text of each typing step. `answers` are what the person does
 * each time the run pauses, before pressing Continue: the run must pause exactly that often. `gap` names something the recorder is known not
 * to do: the case is expected to fail, and says so loudly on the day it passes. `gate` is the practice site's bot check.
 */
const OUT = `document.getElementById('out')?.textContent`;
/** The address without its query, for sites whose pages speak for themselves. */
const PATH = `location.host + location.pathname`;

/** The practice site's cases. */
export const LOCAL = [
  {
    id: 'search-enter',
    start: '/search',
    act: async (p) => {
      await p.click('textarea');
      await p.type('oya browser');
      await p.press('Return');
      await p.click('text=oya browser result 2 site2.example');
      await p.see('text=article 2');
    },
  },
  {
    id: 'search-suggestion',
    start: '/search',
    act: async (p) => {
      await p.click('textarea');
      await p.type('oya');
      await p.click('[role=option]:has(b:not(:empty))');
      await p.see('a[href*="n=1"]');
    },
  },
  {
    id: 'search-autofocus',
    start: '/search',
    act: async (p) => {
      await p.eval(`document.querySelector('textarea').focus()`);
      await p.type('weather paris');
      await p.press('Return');
      await p.see('a[href*="n=1"]');
    },
  },
  {
    id: 'overlay',
    start: '/late-overlay',
    act: async (p) => {
      await p.click('#go');
      await p.until(`!document.getElementById('cover')`);
      await p.click('#open');
    },
  },
  {
    id: 'moving',
    start: '/moving',
    act: async (p) => {
      await p.click('#go');
      await p.click('#take');
    },
  },
  {
    id: 'late-enable',
    start: '/late-enable',
    act: async (p) => {
      await p.click('#mail');
      await p.type('a@b.co');
      await p.until(`!document.getElementById('join').disabled`);
      await p.click('#join');
    },
  },
  {
    id: 'rerender',
    start: '/rerender',
    act: async (p) => {
      await p.click('[name=name]');
      await p.type('Ada');
      await p.click('button');
      await p.click('[name=name]');
      await p.type('Bo');
      await p.click('button');
    },
    want: { typed: ['Ada', 'Bo'] },
  },
  {
    id: 'masked-phone',
    start: '/masked',
    act: async (p) => {
      await p.click('#tel');
      await p.type('4155550123');
      await p.click('#ok');
    },
  },
  {
    id: 'code-boxes',
    start: '/otp',
    act: async (p) => {
      await p.click('[aria-label="Digit 1"]');
      await p.type('482913');
    },
  },
  {
    id: 'calendar',
    start: '/calendar',
    act: async (p) => {
      await p.click('#pick');
      await p.click('[aria-label="Next month"]');
      await p.click('[aria-label="Next month"]');
      await p.click('[aria-label="17 March 2030"]');
    },
  },
  {
    id: 'rows',
    start: '/rows',
    act: async (p) => {
      await p.click('tr:nth-child(3) button:nth-child(2)');
      await p.click('tr:nth-child(3) button:nth-child(1)');
    },
  },
  {
    id: 'new-tab',
    start: '/tabs',
    act: async (p) => {
      await p.click('a');
      await p.see('#note');
      await p.click('#note');
      await p.type('hello');
      await p.click('#ok');
    },
  },
  {
    id: 'frame',
    start: '/frame',
    act: async (p) => {
      await p.until(`document.querySelector('iframe').contentDocument.readyState === 'complete'`);
      await p.clickIn('iframe', '#card');
      await p.type('4242');
      await p.clickIn('iframe', '#pay');
    },
    gap: 'steps inside an embedded frame, on stock Electron',
  },
  {
    id: 'rich-text',
    start: '/editor',
    act: async (p) => {
      await p.click('#e');
      await p.type('Dear Ada');
      await p.press('Return');
      await p.type('Thanks');
      await p.click('#ok');
    },
  },
  {
    id: 'multi-line',
    start: '/lines',
    act: async (p) => {
      await p.click('#a');
      await p.type('1 High St');
      await p.press('Return');
      await p.type('Leeds');
      await p.click('#ok');
    },
  },
  {
    id: 'keyboard-only',
    start: '/keys',
    act: async (p) => {
      await p.click('[name=a]');
      await p.type('Ada');
      await p.press('Tab');
      await p.type('Lovelace');
      await p.press('Tab');
      await p.press('Space');
      await p.press('Tab');
      await p.press('Return');
    },
  },
  {
    id: 'wizard',
    start: '/wizard',
    act: async (p) => {
      await p.click('text=Start');
      await p.click('text=Choose Pro');
      await p.click('text=Confirm');
    },
  },
  {
    id: 'slider-keys',
    start: '/slider',
    act: async (p) => {
      await p.eval(`document.getElementById('v').focus()`);
      await p.press('Right');
      await p.press('Right');
    },
  },
  {
    id: 'slider-mouse',
    start: '/slider',
    act: async (p) => {
      await p.clickAt('#v', 0.8);
    },
  },
  {
    id: 'date-field',
    start: '/date',
    act: async (p) => {
      await p.clickAt('#d', 0.12);
      await p.type('04172001');
      await p.click('#ok');
    },
  },
  {
    id: 'choices',
    start: '/choose',
    act: async (p) => {
      await p.eval(`document.getElementById('s').focus()`);
      await p.type('L');
      await p.click('#combo');
      await p.click('text=Green');
      await p.click('[value=sea]');
      await p.click('#ok');
    },
  },
  {
    id: 'css-hover',
    start: '/hover',
    act: async (p) => {
      await p.hover('text=Products');
      await p.click('#x');
    },
  },
  {
    id: 'script-hover',
    start: '/jshover',
    act: async (p) => {
      await p.hover('#t');
      await p.click('text=Sign out');
    },
    gap: 'a menu a script opens on hover, with no ARIA',
  },
  {
    id: 'feed',
    start: '/feed',
    act: async (p) => {
      await p.wheel(700);
      await p.wheel(700);
      await p.see('text=Post 25');
      await p.click('text=Post 25');
    },
  },
  {
    id: 'shadow',
    start: '/shadow',
    act: async (p) => {
      await p.click('input');
      await p.type('Leeds');
      await p.click('button');
    },
  },
  {
    id: 'slow-page',
    start: '/slow',
    act: async (p) => {
      await p.click('a');
      await p.click('#ok');
    },
  },
  {
    id: 'back',
    start: '/results?q=x',
    act: async (p) => {
      await p.click('a[href*="n=1"]');
      await p.see('text=article 1');
      await p.back();
      await p.click('a[href*="n=3"]');
      await p.see('text=article 3');
    },
  },
  {
    id: 'retype',
    start: '/clear',
    act: async (p) => {
      await p.click('#t', 3);
      await p.press('Backspace');
      await p.type('Nwe');
      await p.press('Backspace');
      await p.press('Backspace');
      await p.type('ew');
      await p.click('#ok');
    },
  },
  {
    id: 'emptied',
    start: '/clear',
    act: async (p) => {
      await p.click('#t', 3);
      await p.press('Backspace');
      await p.click('#ok');
    },
  },
  {
    id: 'address-bar',
    start: '/clear',
    act: async (p) => {
      await p.go(p.origin + '/child');
      await p.click('#note');
      await p.type('x');
      await p.click('#ok');
    },
  },
  {
    id: 'bot-check-replay',
    start: '/search',
    gate: 1,
    act: async (p) => {
      await p.click('textarea');
      await p.type('oya');
      await p.press('Return');
      await p.see('a[href*="n=1"]');
    },
    // The first Continue comes too early, with the check still up: the run must ask again, not go on.
    answers: [
      async () => {},
      async (p) => {
        await p.takeOver();
        await p.click('#solve');
      },
    ],
  },
  {
    id: 'bot-check-recorded',
    start: '/search',
    gate: 0,
    act: async (p) => {
      await p.click('textarea');
      await p.type('oya');
      await p.press('Return');
      await p.click('#solve');
      await p.see('a[href*="n=1"]');
    },
    want: { note: 'showed a bot check here', without: '/sorry' },
  },
  {
    // Each question replaces the last one's field with an empty one of the same name.
    id: 'quiz',
    start: '/quiz',
    act: async (p) => {
      await p.click('input');
      await p.type('abcdefghi');
    },
    want: { typed: ['abc', 'def', 'ghi'] },
  },
  {
    id: 'suggestion-arrows',
    start: '/plain-suggest',
    act: async (p) => {
      await p.click('[name=q]');
      await p.type('ab');
      for (let i = 0; i < 2; i++) await p.press('Down');
      await p.press('Return');
      await p.until(`location.pathname === '/results'`);
    },
    proof: `new URLSearchParams(location.search).get('q')`,
  },
  {
    // The list comes 1.5 s after the typing, and the page ignores the arrows until then: replay has to wait for it.
    id: 'suggestion-arrows-slow',
    start: '/slow-suggest',
    act: async (p) => {
      await p.click('[name=q]');
      await p.type('ab');
      await p.see('li');
      for (const key of ['Down', 'Down', 'Down', 'Up']) await p.press(key);
      await p.press('Return');
      await p.until(`location.pathname === '/results'`);
    },
    proof: `new URLSearchParams(location.search).get('q')`,
  },
  {
    // Counts every press, so one sent twice shows; the button moves on each, so the replay has to wait for it.
    id: 'pressed-once',
    start: '/counter',
    act: async (p) => {
      for (let i = 0; i < 3; i++) await p.click('#add');
    },
  },
  {
    id: 'captcha-mentioned',
    start: '/captcha-form',
    act: async (p) => {
      await p.click('#m');
      await p.type('hello');
      await p.click('#ok');
    },
  },
].map((c) => ({ proof: OUT, ...c }));

/** Real sites, read-only: searching, following links and choosing options, never an account or a purchase. */
export const LIVE = [
  {
    id: 'wikipedia',
    start: 'https://en.wikipedia.org/wiki/Main_Page',
    act: async (p) => {
      await p.click('a[href*="Special:Search"].cdx-button, .search-toggle');
      await p.click('input[name=search]');
      await p.type('Ada Lovelace');
      await p.press('Return');
      await p.until(`location.pathname === '/wiki/Ada_Lovelace'`);
      await p.click('#mw-content-text a[href$="/wiki/Charles_Babbage"]');
      await p.until(`/Babbage/.test(location.pathname)`);
    },
  },
  {
    id: 'duckduckgo',
    start: 'https://duckduckgo.com/',
    act: async (p) => {
      await p.click('[name=q]');
      await p.type('oya browser');
      await p.press('Return');
      await p.until(`location.search.includes('q=oya')`);
    },
    proof: `new URLSearchParams(location.search).get('q')`,
  },
  {
    id: 'bing',
    start: 'https://www.bing.com/',
    act: async (p) => {
      await p.click('[name=q]');
      await p.type('playwright docs');
      await p.press('Return');
      await p.see('#b_results h2 a');
    },
    proof: `new URLSearchParams(location.search).get('q')`,
  },
  {
    id: 'google',
    start: 'https://www.google.com/',
    act: async (p) => {
      await p.click('[name=q]');
      await p.type('oya browser');
      await p.press('Return');
      await p.until(`location.pathname === '/search'`);
    },
    proof: `new URLSearchParams(location.search).get('q')`,
  },
  {
    id: 'stackoverflow',
    start: 'https://stackoverflow.com/questions',
    act: async (p) => {
      await p.click('a[href="/tags"], a[href="/questions?tab=Unanswered"]');
      await p.until(`location.pathname + location.search !== '/questions'`);
    },
  },
  {
    id: 'youtube',
    start: 'https://www.youtube.com/',
    act: async (p) => {
      await p.click('[name=search_query]');
      await p.type('lofi');
      await p.press('Return');
      await p.see('ytd-video-renderer');
    },
    proof: `location.search`,
  },
  {
    id: 'github',
    start: 'https://github.com/nodejs/node',
    act: async (p) => {
      await p.click('a[href="/nodejs/node/issues"]');
      await p.until(`/issues/.test(location.pathname)`);
      await p.click('a[href="/nodejs/node/pulls"]');
      await p.until(`/pulls/.test(location.pathname)`);
    },
  },
  {
    id: 'hackernews',
    start: 'https://news.ycombinator.com/',
    act: async (p) => {
      await p.click('a[href="newest"]');
      await p.until(`/newest/.test(location.pathname)`);
      await p.click('a[href="ask"]');
      await p.until(`/ask/.test(location.pathname)`);
    },
  },
  {
    id: 'mdn',
    start: 'https://developer.mozilla.org/en-US/docs/Web/API/Element',
    act: async (p) => {
      await p.click('article a[href="/en-US/docs/Web/API/Node"], main a[href="/en-US/docs/Web/API/Node"]');
      await p.until(`/API.Node$/.test(location.pathname)`);
    },
  },
  {
    id: 'npm',
    start: 'https://www.npmjs.com/',
    act: async (p) => {
      await p.click('input[name=q]');
      await p.type('eslint');
      await p.press('Return');
      await p.until(`/search/.test(location.pathname)`);
    },
    proof: `new URLSearchParams(location.search).get('q')`,
  },
  {
    id: 'amazon',
    start: 'https://www.amazon.com/',
    act: async (p) => {
      await p.click('#twotabsearchtextbox, #nav-bb-search');
      await p.type('usb c cable');
      await p.press('Return');
      await p.see('[data-component-type="s-search-result"]');
    },
    proof: `new URLSearchParams(location.search).get('k') || new URLSearchParams(location.search).get('field-keywords')`,
  },
  {
    id: 'todomvc',
    start: 'https://todomvc.com/examples/react/dist/',
    act: async (p) => {
      await p.click('.new-todo');
      await p.type('milk');
      await p.press('Return');
      await p.type('eggs');
      await p.press('Return');
      await p.click('li:nth-child(2) .toggle');
    },
    proof: `[...document.querySelectorAll('.todo-list li')].map(l => l.className + l.innerText).join()`,
  },
  {
    id: 'saucedemo',
    start: 'https://www.saucedemo.com/',
    act: async (p) => {
      await p.click('#user-name');
      await p.type('standard_user');
      await p.click('#password');
      await p.type('secret_sauce');
      await p.click('#login-button');
      await p.click('#item_4_title_link');
      await p.see('.inventory_details_name');
    },
    vars: { password: 'secret_sauce' },
    proof: `document.querySelector('.inventory_details_name')?.innerText`,
  },
  {
    id: 'react-select',
    start: 'https://react-select.com/home',
    act: async (p) => {
      await p.click('#react-select-2-input, [id^=react-select][role=combobox]');
      await p.type('gre');
      await p.press('Return');
    },
    proof: `document.querySelector('[class*=singleValue]')?.innerText`,
  },
  {
    id: 'heroku-dropdown',
    start: 'https://the-internet.herokuapp.com/dynamic_loading/2',
    act: async (p) => {
      await p.click('#start button');
      await p.see('#finish');
      await p.click('text=Elemental Selenium');
    },
    proof: `document.querySelector('#finish')?.innerText || ${PATH}`,
  },
].map((c) => ({ live: true, proof: PATH, ...c }));
