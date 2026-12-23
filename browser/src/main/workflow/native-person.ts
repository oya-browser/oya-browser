/** Waiting for the person: a run that meets a website's bot check stops there until somebody answers it. */
import timers from 'node:timers/promises';
import type { DriverTab } from '../actions/driver.ts';
import { botCheck } from '../tabs/bot-check.ts';
import { asksForPerson, stillThere, type Asking } from './native-report.ts';
import { NATIVE_VALIDATION } from './constants.ts';
/** The first of these tabs showing a bot check, or undefined. */
export const checkIn = (tabs: DriverTab[]): DriverTab | undefined =>
  tabs.find(({ view }) => botCheck(view.webContents));
/** Says what the run waits for and in which tab, and settles on Continue. */
type Ask = (said: Asking, tab: DriverTab) => Promise<void>;
/**
 * Pauses for as long as one of `tabs` shows a bot check, one Continue at a time; answers whether it had to.
 * `ask` says so and settles when the person presses Continue, or rejects when they stop the run.
 */
export async function awaitPerson(tabs: DriverTab[], signal: AbortSignal, ask: Ask): Promise<boolean> {
  let asked = false;
  for (let tab = await lingering(tabs, signal); tab; tab = await lingering(tabs, signal)) {
    const host = String(botCheck(tab.view.webContents));
    await ask(asked ? stillThere(host) : asksForPerson(host), tab);
    answerable(tab);
    asked = true;
  }
  return asked;
}
/** The tab still showing a check once it has had time to clear itself, as Cloudflare's often does. */
async function lingering(tabs: DriverTab[], signal: AbortSignal): Promise<DriverTab | undefined> {
  const deadline = Date.now() + NATIVE_VALIDATION.BOT_CHECK_MS;
  let tab = checkIn(tabs);
  while (tab && Date.now() < deadline) {
    await timers.setTimeout(NATIVE_VALIDATION.POLL_MS, undefined, { signal });
    answerable(tab);
    tab = checkIn(tabs);
  }
  return tab;
}
/** A check whose tab was closed was never answered: the run did not get past it. */
function answerable({ view }: DriverTab): void {
  if (view.webContents?.isDestroyed() ?? true) throw new Error(CHECK_CLOSED);
}
/** Why a run ends when its check's tab goes. */
const CHECK_CLOSED = 'The tab with the bot check was closed before it was answered.';
