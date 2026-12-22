/**
 * The button system's guard: ui/button.css is the one place a button's look is declared.
 * First-run screens once drew their own buttons, so "Start using Oya" did not match
 * "Continue with Oya". This reads the sources and fails, naming file and line, on a
 * shared look repainted elsewhere and on a hand-written button on the onboarding path.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { rules } from '../../../../../tooling/colours/index.js';

const RENDERER = path.resolve(import.meta.dirname, '../../../../src/renderer');
const HOME = 'ui/button.css';
/** Download, sign in, see it work: the folders where every button comes from the system. */
const PATH = ['features/connection/', 'features/start/', 'features/ask/', 'app/panel/'];
/** What makes a button look like a button; layout (size, margin, alignment) stays free. */
const PAINT = ['background', 'background-color', 'border', 'border-color', 'box-shadow', 'color'];
/** Sign out is red text: a destructive look the system does not have yet, so it keeps its own. */
const OWN_PAINT = ['sign-out'];
const VARIANT = /\.(?:primary|secondary|solid|text)-button(?![\w-])/;

/**
 * Controls on the path that are not buttons in the system's sense: how many each file holds, and
 * what they are. A file over its count fails; a file under it fails too, so this list only shrinks.
 */
const NOT_BUTTONS: Readonly<Record<string, number>> = {
  'app/panel/more-tools.tsx': 2, // the "More" tab and its menu rows
  'app/panel/panel-frame.tsx': 2, // inspect tool tabs and their Clear
  'features/ask/components/ask-toolbar.tsx': 2, // model chip and New chat icon
  'features/ask/components/composer.tsx': 1, // attached file remove icon
  'features/ask/components/messages.tsx': 1, // copy icon
  'features/ask/components/model-card.tsx': 1, // provider radio chips
  'features/ask/components/model-picker.tsx': 1, // listbox trigger
  'features/ask/components/run-card.tsx': 1, // run summary disclosure row
  'features/ask/components/save-offer.tsx': 2, // save chip and an inline link
  'features/connection/components/account-chooser.tsx': 3, // account list rows and remove icon
  'features/connection/components/command-palette.tsx': 1, // command list rows
  'features/connection/components/settings-navigation.tsx': 1, // settings section tabs
  'features/connection/components/technical-model.tsx': 1, // provider choices
  'features/connection/components/toolbar-pills.tsx': 3, // toolbar pills
};

/** Every renderer source with one of the extensions, as a path from the renderer root. */
function files(extension: string): string[] {
  const all = readdirSync(RENDERER, { recursive: true }).map((name) => String(name).split(path.sep).join('/'));
  return all.filter((name) => name.endsWith(extension)).sort();
}

const read = (file: string): string => readFileSync(path.join(RENDERER, file), 'utf8');
const onPath = (file: string): boolean => PATH.some((folder) => file.startsWith(folder));

/** Where rules whose subject matches `subject` declare paint, as `file:line property`. */
function repaints(subject: RegExp): string[] {
  const sheets = files('.css').filter((file) => file !== HOME);
  return sheets.flatMap((file) =>
    rules(read(file))
      .filter((rule) => rule.selector.split(',').some((part) => subject.test(part)))
      .flatMap((rule) => PAINT.filter((p) => rule.declarations.has(p)).map((p) => `${file}:${rule.line} ${p}`)),
  );
}

/** The extra classes on-path screens hand to `<Button className="…">`. */
function extras(): string[] {
  const sources = files('.tsx').filter(onPath).map(read);
  const found = sources.flatMap((source) => [...source.matchAll(/<Button\b(?:[^>]|=>)*?className="([^"]+)"/g)]);
  const classes = new Set(found.flatMap((match) => match[1].split(/\s+/)));
  return [...classes].filter((name) => !OWN_PAINT.includes(name)).sort();
}

describe('buttons', () => {
  it('declare the shared looks only in ui/button.css', () => {
    assert.deepEqual(repaints(VARIANT), []);
  });

  it('take layout, never paint, from a screen’s own class', () => {
    const classes = extras();
    assert.ok(classes.includes('connect-main'), 'the scan finds the connect screen’s main button');
    // The class must be the rule's subject: `.connect-main > .icon` styles the icon, not the button.
    const subject = new RegExp(`\\.(?:${classes.join('|')})(?![\\w-])(?::[\\w-]+(?:\\([^)]*\\))?)*\\s*$`);
    assert.deepEqual(repaints(subject), []);
  });

  it('are never hand-written on the onboarding path', () => {
    const counted = files('.tsx')
      .filter(onPath)
      .map((file) => [file, read(file).match(/<button\b/g)?.length ?? 0] as const)
      .filter(([, count]) => count);
    assert.deepEqual(counted, Object.entries(NOT_BUTTONS));
  });
});
