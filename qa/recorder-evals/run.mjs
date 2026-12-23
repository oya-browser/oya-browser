#!/usr/bin/env node
/**
 * The recorder evals: each case is recorded in the real desktop app by someone clicking and typing, then run with
 * its own Test button. It passes when the run ends as it should and the page ends as the person left it.
 *
 *   npm run build --prefix browser                         (first, the app under test)
 *   node qa/recorder-evals/run.mjs                         the practice site: no network
 *   node qa/recorder-evals/run.mjs --live                  real sites
 *   node qa/recorder-evals/run.mjs rows feed               just these, from either list
 *
 * REPEAT=3 runs each case that many times; one pass does not show it is reliable. JOBS is how many apps run at once.
 * Writes results/latest.json, with every recorded step, and exits 1 when a case fails. A live site that asks for a
 * person is counted on its own: neither a pass nor a failure. Leave Google alone between runs: asking it often is what makes it ask back.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { botCheck } from '../../browser/src/main/tabs/bot-check.ts';
import { launch, sleep } from './app.mjs';
import { serve } from './site.mjs';
import { LIVE, LOCAL } from './cases.mjs';

const REPEAT = Number(process.env.REPEAT || 1);
const JOBS = Number(process.env.JOBS || 5);
/** How long the page may take to settle into its final state after the replay. */
const SETTLE_MS = 8000;
/** The longest one case may take, so a page that hangs costs one case and not the whole run. */
const CASE_MS = 100_000;
const RESULTS = new URL('./results/', import.meta.url);

/** The parts of a step that say what went wrong, without the page's whole element. */
const brief = (s) => ({
  ...{ action: s.action, tab: s.tab, frames: s.frames, enabled: s.enabled, url: s.url, text: s.text, key: s.key },
  ...{
    option: s.option,
    expected: s.expected,
    note: s.captureIssue,
    by: s.candidates?.map((c) => `${c.kind}=${c.value}`),
  },
  id: s.id,
});

/** A site that asked for a person: not a pass, and not the recorder's failure either. */
const BOT_CHECK = /bot check/i;

/** What is wrong with a finished case, or '' when nothing is. */
function wrong({ want = {} }, { note, steps, recorded, run = {}, replayed }) {
  if (!recorded) return 'the case never got its own proof while recording';
  if (want.note && !note.includes(want.note)) return `the recording does not say "${want.note}"`;
  if (want.without && JSON.stringify(steps).includes(want.without)) return `a step holds "${want.without}"`;
  const typed = steps.filter((s) => s.action === 'type').map((s) => s.text);
  if (want.typed && `${typed}` !== `${want.typed}`) return `typing was recorded as "${typed}"`;
  if (run.status !== 'succeeded') return `run ${run.status || 'not started'}: ${run.error || run.notice || note}`;
  if (replayed !== recorded) return `replay left "${replayed}", the person left "${recorded}"`;
  return '';
}

/** The case's result: 'ok', 'FAIL', 'check' (a live site's bot check) or 'gap' (known, and still there). */
function judge(test, out) {
  out.why ||= wrong(test, out);
  if (test.gap) return out.why && !out.why.startsWith('harness:') ? 'gap' : 'FAIL';
  if (test.live && out.why && BOT_CHECK.test(out.why)) return 'check';
  return out.why ? 'FAIL' : 'ok';
}

/** Records and replays one case in its own app. */
async function attempt(test) {
  const site = test.live ? null : await serve({ gate: test.gate });
  const out = { id: test.id };
  let desk;
  try {
    desk = await launch();
    desk.person.origin = site?.origin;
    await Promise.race([walk(test, desk, out), late()]);
  } catch (error) {
    const { url = '', title = '', text = '' } = (desk && (await pageOf(desk.person))) || {};
    const host = botCheck({ getURL: () => url, getTitle: () => title });
    out.why = host
      ? `${host} showed its bot check while recording`
      : `harness: ${String(error.message).split('\n')[0]} (on ${url}, showing "${text}")`;
  } finally {
    await desk?.close();
    site?.close();
  }
  out.result = judge(test, out);
  if (test.gap && !out.why.startsWith('harness:'))
    out.why = out.why ? `known gap: ${test.gap}` : `a known gap now works, so drop its "gap": ${test.gap}`;
  return out;
}

/** In-page: where it is and what it shows, the field with focus first: a failure on another computer has only this to go by. */
const PAGE = `(() => { const f = document.activeElement; const text = [f?.tagName, f?.value, document.body.innerText].join(' ');
  return { url: location.href, title: document.title, text: text.replace(/\\s+/g, ' ').slice(0, 160) }; })()`;
/** The page in view, or undefined when it does not answer. */
const pageOf = (person) => Promise.race([person.eval(PAGE).catch(() => {}), sleep(3000)]);

/** Fails once a case has had its time. */
const late = () => sleep(CASE_MS).then(() => Promise.reject(Error('took longer than ' + CASE_MS / 1000 + 's')));

/** The case itself: record what the person does, then replay it. */
async function walk(test, desk, out) {
  const { person, studio } = desk;
  await person.go((person.origin || '') + test.start);
  await studio.record();
  await test.act(person);
  await sleep(900);
  out.recorded = await person.eval(test.proof);
  const { draft, issues } = await studio.stop();
  out.steps = draft.steps.map(brief);
  out.note = [...issues.map((i) => i.message), ...draft.steps.map((s) => s.captureIssue)].filter(Boolean).join(' ');
  if (!issues.length) await replay(test, desk, out);
}

/** Runs the recording and reads the page it ended on, once it has settled. */
async function replay(test, { person, studio }, out) {
  const before = await person.pages();
  let run = await studio.test({ vars: test.vars });
  for (const answer of test.answers ?? []) {
    if (run.status !== 'paused') throw Error(`the run did not wait for the person: ${run.status}`);
    await answer(person);
    run = await studio.resume();
  }
  const failed = out.steps.findIndex((s) => s.id === run.stepId);
  out.run = { status: run.status, error: run.error, notice: run.notice, step: failed, repairs: run.repairs?.length };
  for (const end = Date.now() + SETTLE_MS; Date.now() < end; await sleep(400)) {
    const seen = await person.since(before, test.proof);
    out.replayed = seen.includes(out.recorded) ? out.recorded : seen[0];
    if (out.replayed === out.recorded) break;
  }
  out.ended = await person.eval('location.href + " · " + document.title').catch(() => undefined);
}

const args = process.argv.slice(2);
const named = args.filter((a) => !a.startsWith('--'));
const chosen = named.length
  ? [...LOCAL, ...LIVE].filter((c) => named.includes(c.id))
  : args.includes('--live')
    ? LIVE
    : LOCAL;
const queue = chosen.flatMap((c) => Array(REPEAT).fill(c));
const results = [];
/** Saved after every case, so a run cut short still says what it found. */
const save = () => writeFileSync(new URL(process.env.OUT || 'latest.json', RESULTS), JSON.stringify(results, null, 1));
mkdirSync(RESULTS, { recursive: true });
const worker = async () => {
  for (let c; (c = queue.shift());) {
    const started = Date.now();
    const result = await attempt(c);
    results.push(result);
    save();
    const secs = ((Date.now() - started) / 1000).toFixed(0);
    console.log(`${result.result.padEnd(5)} ${c.id.padEnd(20)} ${secs}s  ${result.why}`);
  }
};
await Promise.all(Array.from({ length: Math.min(JOBS, queue.length) }, worker));
const count = (result) => results.filter((r) => r.result === result).length;
console.log(
  `${count('ok')} passed, ${count('FAIL')} failed, ${count('check')} stopped by a bot check, ${count('gap')} known gaps`,
);
process.exit(count('FAIL') || !results.length ? 1 : 0);
