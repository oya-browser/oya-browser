/** Describe the actual tab layout without accessing a browser during server rendering. */
'use client';
import { useMemo, useSyncExternalStore } from 'react';
import { TAB_ROWS } from './constants';

/** Listen only while a tab list is mounted and keep one media query per layout. */
function orientationStore(query: string) {
  const media = typeof window === 'undefined' ? undefined : window.matchMedia?.(query);
  return {
    subscribe(listener: () => void) {
      media?.addEventListener('change', listener);
      return () => media?.removeEventListener('change', listener);
    },
    current: () => media?.matches ?? false,
  };
}

/** Resizing changes the reported axis without resetting the visitor's selected tab. */
export function useTabOrientation(group: keyof typeof TAB_ROWS) {
  const store = useMemo(() => orientationStore(TAB_ROWS[group]), [group]);
  const row = useSyncExternalStore(store.subscribe, store.current, () => group === 'capabilities');
  return row ? 'horizontal' : 'vertical';
}
