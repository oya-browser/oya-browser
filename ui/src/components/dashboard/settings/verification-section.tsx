/**
 * The "Verification" panel: the CAPTCHA solver and where MFA lives.
 */
'use client';

import { KeyRound } from 'lucide-react';
import type { KeyConfig } from '../config';
import { SAVED_PLACEHOLDER } from './constants';
import { Row, Secret, Select } from './fields';
import { SectionHeading } from './heading';
import type { SettingsForm } from './use-draft';

/** No solver saved means CapSolver, as the server reads it. */
const DEFAULT_SOLVER = 'capsolver';

/**
 * Whether leaving the key blank keeps the saved one. A key belongs to the solver it was saved for,
 * and the server drops it on a switch, so the field must not promise to keep it then.
 */
function keepsSavedKey(config: KeyConfig, form: SettingsForm): boolean {
  const saved = config.captcha_solver || DEFAULT_SOLVER;
  return !!config.captcha_api_key && form.value('captcha_solver') === saved;
}

/** The panel. A solver key is asked for only once a solver is chosen. */
export default function VerificationSection({
  config,
  form,
}: {
  /** The saved settings. */
  config: KeyConfig;
  /** The draft. */
  form: SettingsForm;
}) {
  return (
    <>
      <SectionHeading title="Verification settings">Choose how browsers handle verification prompts.</SectionHeading>
      <div className="space-y-5">
        <Row id="settings-captcha" label="CAPTCHA solver" hint="Optional automatic solving.">
          <Select
            id="settings-captcha"
            value={form.value('captcha_solver')}
            onChange={(v) => form.set('captcha_solver', v)}
          >
            <option value="">Manual · ask for help</option>
            <option value="capsolver">CapSolver</option>
            <option value="2captcha">2Captcha</option>
          </Select>
        </Row>
        {form.value('captcha_solver') && (
          <Row id="settings-captcha-key" label="Solver API key" hint="From your solver account.">
            <Secret
              id="settings-captcha-key"
              value={form.draft.captcha_api_key ?? ''}
              onChange={(v) => form.set('captcha_api_key', v)}
              placeholder={keepsSavedKey(config, form) ? SAVED_PLACEHOLDER : 'Enter solver API key'}
            />
          </Row>
        )}
      </div>
      <div className="mt-7 flex gap-3 border-t border-border pt-5">
        <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-text-muted" />
        <div>
          <h4 className="text-[13px] font-medium">Two-factor authentication</h4>
          <p className="mt-1 text-[12px] leading-5 text-text-muted">
            Manage MFA inside each profile. If a prompt needs your attention, finish it in the live browser.
          </p>
        </div>
      </div>
    </>
  );
}
