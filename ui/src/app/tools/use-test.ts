/** A single visitor-initiated run owns every check and any pending clipboard feedback. */
'use client';
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import type { Snapshot } from './snapshot';
import { measure } from './_checks';
import { TOOLS, type Tool } from './catalog';
import { begin, EMPTY, summarize, type Report, type Id } from './report';

/** React merges asynchronous completions against the latest state, not a stale render. */
type Update = Dispatch<SetStateAction<Report>>;

/** Browser permission failures, missing clipboard APIs and insecure contexts use the same fallback. */
async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return 'copied' as const;
  } catch {
    return 'manual' as const;
  }
}

/** Publish a single group's result as it arrives. Stop accepting results when its owner ends. */
async function collect(id: Id, signal: AbortSignal, set: Update) {
  const result = await measure(id, signal);
  if (signal.aborted) return;
  set((state) => ({ ...state, current: { ...state.current, [id]: result } }));
}

/** Clear and navigation terminate pending reads and invalidate any clipboard reply. */
function useOwner(set: Update) {
  const activeRef = useRef<AbortController | null>(null);
  useEffect(() => () => activeRef.current?.abort(), []);
  const stop = (cancel: boolean) => {
    activeRef.current?.abort();
    set((s) => (cancel ? { ...s, cancelled: true } : EMPTY));
  };
  return { activeRef, clear: () => stop(false), cancel: () => stop(true) };
}

/** The controller lives for the entire snapshot, including permission waits after completion. */
type Owner = ReturnType<typeof useOwner>['activeRef'];

/** Avoid running a CPU pass or graphics readback during a frame timing measurement. */
async function schedule(tools: readonly Tool[], signal: AbortSignal, set: Update) {
  const timed = ['webgl', 'frames', 'javascript'];
  for (const { id } of tools) if (!timed.includes(id)) void collect(id, signal, set);
  for (const { id } of tools) if (!signal.aborted && timed.includes(id)) await collect(id, signal, set);
}
/** Start independent reads so a slow measurement never hides a fast one. */
function startAll(tools: readonly Tool[], activeRef: Owner, set: Update) {
  return () => {
    activeRef.current?.abort();
    const controller = new AbortController();
    activeRef.current = controller;
    set(begin);
    void schedule(tools, controller.signal, set);
  };
}

/** Associate a clipboard receipt only with the run that requested it. */
function copier(activeRef: Owner, text: string, set: Update) {
  return async () => {
    const run = activeRef.current;
    const receipt = await copy(text);
    if (run && !run.signal.aborted) set((state) => ({ ...state, copy: receipt }));
  };
}

/** Replace the baseline only after the entire file has passed validation. */
function compare(set: Update) {
  return (previous?: Snapshot) =>
    set((s) => ({ ...s, previous, imported: !!previous, only: undefined, copy: undefined }));
}
/** Select either filter, or clear the active one to restore the whole report. */
function filter(set: Update) {
  return (only: Report['only']) => set((s) => ({ ...s, only: s.only === only ? undefined : only }));
}
/** Share activation, progress and comparison between an individual test and the entire lab. */
export function useTest(id?: Id) {
  const [report, set] = useState(EMPTY);
  const { activeRef, clear, cancel } = useOwner(set);
  const tools = id ? TOOLS.filter((tool) => tool.id === id) : TOOLS;
  const view = summarize(report, tools);
  const start = view.running ? undefined : startAll(tools, activeRef, set);
  const copyResults = copier(activeRef, view.text, set);
  const toggle = filter(set);
  return { ...report, ...view, start, copyResults, clear, cancel, toggle, compare: compare(set) };
}

/** Shared view model for lab controls and results. */
export type Test = ReturnType<typeof useTest>;
