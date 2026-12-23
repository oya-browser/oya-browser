/** The saved login offered for the sign-in form in view. Main decides when; this holds it and the person's answer. */
import {
  OFFER_SETTLE_MS,
  type LoginLabel,
  type LoginReply,
  type SignInOffer,
} from '../../../shared/personal-logins.ts';
import { ViewModel } from '../../core/view-model.ts';
import type { OyaBrowser } from '../../core/bridge.ts';

/** The parts of the bridge an offer uses. */
type Bridge = Pick<OyaBrowser, 'personalLogins' | 'onSignInOffer'>;

/** Account names only. */
interface State {
  /** What main last offered. */
  offer: SignInOffer | null;
  /** A fill is on its way, or the offer only just moved the page and a press may have been meant for that. */
  busy: boolean;
  /** The form did not take it. */
  failed: boolean;
}

/** An address as a person names it. */
export const hostOf = (origin: string): string => URL.parse(origin)?.host ?? origin;

/** The one account to offer by name: the only match, or the one just used here. Several others are a choice. */
export function offered({ rows, preferred }: SignInOffer): LoginLabel | undefined {
  return rows.length === 1 ? rows[0] : rows.find((row) => row.id === preferred);
}

/** The row under the toolbar. */
export class SignInViewModel extends ViewModel<State> {
  /** The main process. */
  private readonly bridge: Bridge;

  /** Nothing offered until main says so. */
  constructor(bridge: Bridge) {
    super({ offer: null, busy: false, failed: false });
    this.bridge = bridge;
    this.own(bridge.onSignInOffer((offer) => this.show(offer)));
  }

  /** Fill waits a moment, as main does too. */
  private show(offer: SignInOffer | null): void {
    this.set({ offer, busy: !!offer, failed: false });
    if (offer) setTimeout(() => this.state.offer === offer && this.set({ busy: false }), OFFER_SETTLE_MS);
  }

  /** The person's consent for this one account on this one page. */
  async fill(id: string): Promise<void> {
    const { offer, busy } = this.state;
    if (!offer || busy) return;
    this.set({ busy: true });
    const reply = await this.send({ op: 'sign-in', token: offer.token, id });
    if (this.state.offer === offer) this.set({ busy: false, failed: 'error' in reply });
  }

  /** Not on this page. */
  dismiss(): void {
    const { offer } = this.state;
    if (offer) void this.send({ op: 'skip', token: offer.token });
    this.set({ offer: null });
  }

  /** A lost main process is a fill that did not happen. */
  private send(command: Parameters<Bridge['personalLogins']>[0]): Promise<LoginReply> {
    return this.bridge.personalLogins(command).catch(() => ({ error: 'unavailable' }));
  }
}
