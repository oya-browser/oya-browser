/** Insert the theme before the page paints, outside React's client-rendered head. */
'use client';

import { useRef } from 'react';
import { useServerInsertedHTML } from 'next/navigation';
import { THEME_SCRIPT } from '@/lib/theme-script';

/** Streaming can flush the head repeatedly. Each document needs just one OS preference listener. */
export function ThemeBootstrap({ nonce }: { /** The current response's CSP nonce. */ nonce?: string }) {
  const inserted = useRef(false);
  useServerInsertedHTML(() => {
    if (inserted.current) return null;
    inserted.current = true;
    return <script nonce={nonce} dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />;
  });
  return null;
}
