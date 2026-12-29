/** Production General settings, using the native preference bridge and offline stand-ins for unrelated services. */
/* global window, document */
import { createRoot } from 'react-dom/client';
import { AccountPage } from '../../src/renderer/features/connection/components/account-page.tsx';
import { build } from '../unit/renderer/features/connection/harness.ts';
import '../../src/renderer/core/tokens.css';
import '../../src/renderer/app/shell.css';

const models = build(window.privacyFixture);
window.privacyFixture.changed((value) => models.fake.emit('onPrivacyPreference', value));
createRoot(document.getElementById('root')!).render(<AccountPage {...models} hidden={false} setup={undefined} />);
