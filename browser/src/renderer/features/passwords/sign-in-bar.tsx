/**
 * "Sign in as …?" in the bookmarks bar's row, over a page with a sign-in form a saved login fits. It takes no
 * focus and moves nothing the bar did not already hold, so ignoring it costs nothing.
 */
import type { KeyboardEvent, ReactNode } from 'react';
import type { LoginLabel, SignInOffer } from '../../../shared/personal-logins.ts';
import { useViewModel } from '../../hooks/index.ts';
import { Button, Icon, IconButton } from '../../ui/index.ts';
import type { PasswordViewModel } from './view-model.ts';
import { hostOf, offered } from './sign-in-view-model.ts';
import './sign-in-bar.css';

/** What the bar is given. */
interface Props {
  /** The offer, and the picker for when several accounts fit. */
  passwords: PasswordViewModel;
  /** The agent banner has the row. */
  covered: boolean;
  /** What the row still offers from the bookmarks bar: Bookmarks, History and Downloads. */
  children?: ReactNode;
}

/** The form refused; the person can still sign in by hand. */
const FAILED = 'Couldn’t fill this form. Copy the login from your password manager or type it in.';

/** "Saved for example.com", when that is not the page's own address. */
const savedFor = (offer: SignInOffer, row: LoginLabel): string =>
  row.origin === offer.origin ? '' : `Saved for ${hostOf(row.origin)}`;

/** Read out once when an offer appears, with where it is. */
function announcement(offer: SignInOffer | null): string {
  if (!offer) return '';
  const who = offered(offer)?.username;
  return `Saved login available${who ? ` for ${who}` : ''}, in the row under the toolbar.`;
}

/** The question, or why the last answer did not work. */
function OfferText({
  offer,
  row,
  failed,
}: {
  /** On show. */ offer: SignInOffer;
  /** Named. */ row?: LoginLabel;
  /** Refused. */ failed: boolean;
}) {
  if (failed) return <span role="alert">{FAILED}</span>;
  if (!row) return <>{offer.rows.length} saved logins for this site</>;
  return (
    <>
      Sign in as{' '}
      <strong>
        <bdi>{row.username}</bdi>
      </strong>
      ? <span className="sign-in-saved-for">{savedFor(offer, row)}</span>
    </>
  );
}

/** Fill the named account, or choose among several. */
function OfferAction({
  passwords,
  offer,
  row,
}: {
  /** The models. */ passwords: PasswordViewModel;
  /** On show. */ offer: SignInOffer;
  /** Named. */ row?: LoginLabel;
}) {
  const { busy, failed } = useViewModel(passwords.signIn);
  if (!row)
    return (
      <Button variant="solid" compact id="sign-in-choose" onClick={() => void passwords.open('pick')}>
        Choose account…
      </Button>
    );
  const about = [`Fill the login for ${row.username}`, savedFor(offer, row)].filter(Boolean).join('. ');
  return (
    <Button
      variant="solid"
      compact
      id="sign-in-fill"
      aria-disabled={busy}
      title={about}
      onClick={() => void passwords.signIn.fill(row.id)}
    >
      {failed ? 'Try again' : 'Fill'}
    </Button>
  );
}

/** The bar. Its status stays mounted, so a screen reader hears each offer once. */
export function SignInBar({ passwords, covered, children }: Props) {
  const { offer, failed } = useViewModel(passwords.signIn);
  const row = offer ? offered(offer) : undefined;
  const escape = (event: KeyboardEvent) => event.key === 'Escape' && passwords.signIn.dismiss();
  return (
    <>
      <span className="sr-only" role="status">
        {covered ? '' : announcement(offer)}
      </span>
      {offer && !covered && (
        <div className="sign-in-bar" id="sign-in-bar" role="group" aria-label="Saved login" onKeyDown={escape}>
          <Icon name="key" />
          <span className="sign-in-text" title={row?.username}>
            <OfferText offer={offer} row={row} failed={failed} />
          </span>
          {children}
          <OfferAction passwords={passwords} offer={offer} row={row} />
          <IconButton
            icon="close"
            id="sign-in-dismiss"
            label="Dismiss saved login"
            onClick={() => passwords.signIn.dismiss()}
          />
        </div>
      )}
    </>
  );
}
