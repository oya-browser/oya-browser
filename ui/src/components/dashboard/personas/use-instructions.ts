/** Private profile guidance has its own lifetime, independent of dashboard list refreshes. */
import { useEffect, useState } from 'react';
import { fetchInstructions } from './persona-api';

/** Do not offer a blank edit until we know what the profile already holds. */
const start = (key: string, id?: string) => ({ key, id, text: '', saved: '', loading: true, failed: false });

/** Never render another identity's draft, even for the frame before the effect runs. */
function useDraft(key: string, id?: string) {
  const [draft, set] = useState(() => start(key, id));
  if (draft.key !== key || draft.id !== id) set(start(key, id));
  return { draft, set };
}

/** A refreshed key changes how we save this project, without replacing an in-progress edit. */
function useLoaded(key: string, id?: string, project?: string | null) {
  const scope = project ? 'project:' + project : 'key:' + key;
  const { draft, set } = useDraft(scope, id);
  const loading = draft.loading;
  useEffect(() => {
    if (loading && key && id) return load(key, id, scope, set);
  }, [key, scope, id, loading, set]);
  return { draft, set };
}

/** Ignore late reads when the drawer closes, changes profile or switches projects. */
function load(key: string, id: string, scope: string, set: ReturnType<typeof useDraft>['set']) {
  const controller = new AbortController();
  const apply = (text?: string) => {
    if (controller.signal.aborted) return;
    set({ key: scope, id, text: text ?? '', saved: text ?? '', loading: false, failed: text === undefined });
  };
  fetchInstructions(key, id).then(apply, () => apply());
  return () => controller.abort();
}

/** An acknowledgement updates only the exact draft submitted, even after closing and reopening. */
export function useInstructions(key: string, id?: string, project?: string | null) {
  const { draft, set } = useLoaded(key, id, project);
  const { text, saved, loading, failed } = draft;
  const change = (value: string) => set({ ...draft, text: value });
  const edit = text.trim() === saved ? undefined : text.trim();
  const confirm = (value: string) =>
    set((current) => (current === draft ? { ...draft, text: value, saved: value } : current));
  return { text, edit, change, loading, failed, confirm };
}
