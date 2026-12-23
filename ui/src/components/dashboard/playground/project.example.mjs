/** What this project is doing, as short text to print. */
export function projectReport(oya) {
  const lines = (items, none) => items.join('\n') || none;
  return {
    /** How many browsers are in each state, and the ones running now. */
    async status() {
      const { project, sessions } = await oya.control.overview();
      const live = sessions.filter(({ state }) => ['pending', 'provisioning', 'ready'].includes(state));
      const rows = live.map(({ id, state, provider, costUsd }) => `  ${id}  ${state}  ${provider}  $${costUsd}`);
      return lines([`${project.name}: ${live.length} running, ${sessions.length} in all`, ...rows], '');
    },
    /** The ten newest events, oldest first. */
    async events() {
      const { events } = await oya.control.overview();
      const newest = [...events].sort((a, b) => a.id - b.id).slice(-10);
      return lines(
        newest.map(({ at, type }) => `${new Date(at).toISOString()}  ${type}`),
        'No events yet.',
      );
    },
    /** Each profile and the device it always presents. */
    async profiles() {
      const profiles = await oya.personas.list();
      const device = ({ platform, timezone, locale, screen }) => [platform, timezone, locale, screen].join(' · ');
      return lines(
        profiles.map(({ name, fingerprint }) => `${name}: ${device(fingerprint)}`),
        'No profiles yet.',
      );
    },
    /** The browser vendors the same code can run on. */
    async vendors() {
      const { providers } = await oya.config.get();
      return lines(
        providers.map(({ label, configured }) => `${configured ? 'ready  ' : 'not set'}  ${label}`),
        '',
      );
    },
  };
}
