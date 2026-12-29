/** Opt into Chromium's native privacy signal before ready, without touching page code or request handlers. */
import type { CommandLine } from 'electron';
import type { ConfigStore } from './config-store.ts';
import { desktopRuntime } from './runtime.ts';
import { GPC_FEATURE, GPC_CHROMIUM } from './constants.ts';

/** Only builds with verified native HTTPS and navigator behavior expose this setting. */
interface Runtime {
  /** The desktop operating system, never a persona value. */
  platform: NodeJS.Platform;
  /** Actual linked Chromium version from Electron. */
  chrome?: string;
}

/** Explicit process flags take precedence. Never claim control of a deployment-supplied policy. */
function declared(flags: string) {
  return flags.split(',').some((entry) => entry.trim().split(/[<:]/)[0] === GPC_FEATURE);
}

/** Limit startup access to the two operations needed to preserve existing flags. */
type Switches = Pick<CommandLine, 'getSwitchValue' | 'appendSwitch'>;

/** Read the platform of this process before any page or profile exists. */
const native: Runtime = { platform: process.platform, chrome: process.versions.chrome };

/** Return the actual startup choice, or undefined when no local choice is available. */
export function launchPrivacy(config: ConfigStore, command: Switches, managed: boolean, runtime = native) {
  if (managed || runtime.platform !== 'darwin' || runtime.chrome !== GPC_CHROMIUM || !desktopRuntime(config)) return;
  const enabled = command.getSwitchValue('enable-features');
  if (declared(enabled) || declared(command.getSwitchValue('disable-features'))) return;
  const opted = config.privacyAtStartup();
  if (opted) command.appendSwitch('enable-features', [enabled, GPC_FEATURE].filter(Boolean).join(','));
  return opted;
}
