/**
 * The fleet console. A thousand browsers in a table with their health, one
 * of them open on the right, and a keyboard to move between them. The state
 * lives in _console/use-console.ts; the parts render from it.
 */
'use client';

import { useAuth } from '@/components/auth-provider';
import Header from '@/components/dashboard/header';
import Navigation from './_console/navigation';
import { TABS } from './_console/view';
import styles from './_console/workspace.module.css';
import { ConsoleBody } from './_console/console-body';
import { ConsoleDialogs } from './_console/console-dialogs';
import { useConsole } from './_console/use-console';
import { useConnectDesktop } from '@/components/dashboard/hooks/use-connect-desktop';

/** The console page. */
export default function DashboardPage() {
  const c = useConsole();
  const { view, apiKey } = c;
  useConnectDesktop(apiKey, useAuth().token);
  const destination = TABS.find((item) => item.key === view.tab)!.label;
  return (
    <div className={`workspace-page console-shell ${styles.shell}`}>
      <Header apiKey={apiKey} setApiKey={c.openProject} destination={destination} />
      <Navigation c={c} />
      <main id="console-destination" tabIndex={-1} aria-label={destination} className={styles.content}>
        <ConsoleBody c={c} />
      </main>
      <ConsoleDialogs c={c} />
    </div>
  );
}
