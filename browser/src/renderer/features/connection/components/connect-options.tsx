/**
 * The first-run screen: an ink hero beside one main sign-in, with every other way to connect one click
 * away as a small tile, so a new person sees a single obvious button. A server address and key are no
 * longer asked for here: the way out, "Just browse", is the card's footer button (setup-screen.tsx).
 */
import { useViewModel } from '../../../hooks/index.ts';
import { Button, Icon } from '../../../ui/index.ts';
import type { SetupViewModel } from '../view-models/setup-view-model.ts';
import { BrandMark, type BrandLogo } from './brand-marks.tsx';

/** One other way to connect: its name, its mark, and what choosing it starts. */
interface Tile {
  /** The name people know it by. */ name: string;
  /** Its logo; the key icon stands in where there is none. */ logo?: BrandLogo;
  /** Starts this way of connecting. */ run: (vm: SetupViewModel) => void;
}

/** An AI app on this computer, opening that app's connect steps by the agent id main reports. */
const app = (name: string, logo: BrandLogo, id: string): Tile => ({
  name,
  logo,
  run: (vm) => vm.onboarding.openDetail('agents', id),
});

/** Every way to connect besides the main sign-in, in reading order. */
const TILES: Tile[] = [
  { name: 'ChatGPT', logo: 'openai', run: (vm) => void vm.onboarding.connectChatgpt() },
  app('Claude Code', 'claude', 'claude-code'),
  app('Codex', 'openai', 'codex'),
  app('Cursor', 'cursor', 'cursor'),
  app('VS Code', 'vscode', 'vscode'),
  { name: 'Your AI key', run: (vm) => vm.onboarding.openDetail('model') },
];

/** The ink panel: the headline setup focuses, over a lime ring that is only decoration. */
function Hero() {
  return (
    <header className="connect-hero">
      <span className="connect-ring" aria-hidden="true" />
      <h1 tabIndex={-1}>Turn on AI mode</h1>
      <p>Connect the browser your way.</p>
    </header>
  );
}

/** The one solid button: sign in with Oya. */
function MainButton({ vm }: { /** Setup owner. */ vm: SetupViewModel }) {
  return (
    <Button
      type="button"
      variant="primary"
      block
      className="connect-main"
      onClick={() => void vm.onboarding.technical.signIn()}
    >
      <span className="connect-main-mark">
        <BrandMark logo="oya" />
      </span>
      <span className="connect-main-text">
        Continue with Oya
        <small>Sign in with your Oya account</small>
      </span>
      <Icon name="forward" />
    </Button>
  );
}

/** The other ways, as a grid of small buttons with their marks. */
function Tiles({ vm }: { /** Setup owner. */ vm: SetupViewModel }) {
  return (
    <div className="connect-tiles">
      {TILES.map((tile) => (
        <Button
          type="button"
          variant="secondary"
          block
          className="connect-tile"
          key={tile.name}
          onClick={() => tile.run(vm)}
        >
          {tile.logo ? <BrandMark logo={tile.logo} /> : <Icon name="key" />}
          {tile.name}
        </Button>
      ))}
    </div>
  );
}

/** Oya sign-in progress and failure, shown under the buttons so every option stays in view. */
function SignInStatus({ vm }: { /** Setup owner. */ vm: SetupViewModel }) {
  const flow = vm.onboarding.technical;
  const s = useViewModel(flow);
  if (s.busy)
    return (
      <div role="status" className="connect-status">
        <p>{s.progress}</p>
        <Button onClick={() => flow.cancel()}>Cancel sign-in</Button>
      </div>
    );
  if (!s.error) return null;
  return (
    <div className="setup-error" role="alert">
      <p>{s.error}</p>
      <Button onClick={() => void flow.signIn()}>Try again</Button>
    </div>
  );
}

/**
 * The hero and every way to connect. While any sign-in runs every option is off, so none can start a
 * second one: each view model guards only its own flow, and this fieldset is what stops the other.
 */
export function ConnectOptions({ vm }: { /** Setup owner. */ vm: SetupViewModel }) {
  const technical = useViewModel(vm.onboarding.technical);
  const flow = useViewModel(vm.onboarding);
  return (
    <>
      <Hero />
      <fieldset className="connect-options" disabled={technical.busy || flow.busy}>
        <MainButton vm={vm} />
        <p className="connect-label">Or connect another way</p>
        <Tiles vm={vm} />
      </fieldset>
      <SignInStatus vm={vm} />
    </>
  );
}
