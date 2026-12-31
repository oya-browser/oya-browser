/** Bounded, production-only synchronization of signed desktop releases. */
/** Kubelet projects the two update feeds here without restarting the server. */
export const DESKTOP_CHANNELS = '/var/run/oya/desktop';
/** The public release repository is fixed so a feed cannot choose a download host. */
export const RELEASES = 'https://github.com/oya-browser/oya-browser/releases/download/';
/** Limit a single installer to 512 MiB even if the remote length is incorrect. */
export const MAX_ASSET = 536_870_912;
/** Each file record has a URL, hash and size. */
export const RECORD_LINES = 3;
/** Keep one slow transfer from preventing the next synchronization. */
export const TRANSFER_MS = 120_000;
/** Check for newly mounted feeds after the previous pass finishes. */
export const REFRESH_MS = 30_000;
/** The first suffix in each list is the file that electron-updater downloads. */
export const CHANNELS = {
  mac: { feed: 'latest-mac.yml', suffixes: ['universal.zip', 'universal.dmg'] },
  windows: { feed: 'latest.yml', suffixes: ['x64.exe'] },
} as const;
