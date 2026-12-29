/** Native opt-out startup stays independent of keychain access, profiles and managed launches. */
import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ConfigStore } from '../../../../src/main/app/config-store.ts';
import { applyTelemetryFlags } from '../../../../src/anonymity/telemetry.ts';
import { applyDNSLeakPrevention } from '../../../../src/anonymity/proxy.ts';
import { launchPrivacy } from '../../../../src/main/app/global-privacy.ts';
import { GPC_CHROMIUM, GPC_FEATURE } from '../../../../src/main/app/constants.ts';

const mac = { platform: 'darwin' as const, chrome: GPC_CHROMIUM };

/** Capture native switches without mutating the test runner. */
function switches(initial: Record<string, string> = {}) {
  const appended: string[] = [];
  return {
    appended,
    getSwitchValue: (name: string) => initial[name] ?? '',
    appendSwitch: (name: string, value?: string) => {
      initial[name] = value ?? '';
      appended.push(name + '=' + value);
    },
  };
}

describe('Global Privacy Control at startup', () => {
  let dir: string;
  const make = (env = {}) => new ConfigStore({ dir: () => dir, env });
  const seed = (saved: unknown) => fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(saved));
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oya-privacy-'));
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('starts at browser default and requires an explicit boolean opt-in', () => {
    const args = switches();
    assert.equal(launchPrivacy(make(), args, false, mac), false);
    for (const value of [undefined, null, false, 'true', 1]) {
      seed({ ui: { globalPrivacyControl: value } });
      assert.equal(launchPrivacy(make(), args, false, mac), false);
    }
    assert.deepEqual(args.appended, []);
  });

  it('restores the opt-in alongside other switches and reverses on the following launch', () => {
    const store = make();
    store.load();
    store.merge({ ui: { theme: 'dark' } });
    assert.equal(store.saveGlobalPrivacyControl(true), true);
    const args = switches({ 'enable-features': 'Unrelated:mode/one' });
    assert.equal(launchPrivacy(make(), args, false, mac), true);
    assert.deepEqual(args.appended, ['enable-features=Unrelated:mode/one,' + GPC_FEATURE]);
    assert.equal(make().load().ui?.theme, 'dark');
    assert.equal(store.saveGlobalPrivacyControl(false), true);
    const next = switches();
    assert.equal(launchPrivacy(make(), next, false, mac), false);
    assert.deepEqual(next.appended, []);
  });

  it('retains explicit feature restrictions through every startup flag writer', () => {
    seed({ ui: { globalPrivacyControl: true } });
    const commandLine = switches({ 'disable-features': 'Other,' + GPC_FEATURE });
    const app = { commandLine } as Electron.App;
    applyTelemetryFlags(app);
    applyDNSLeakPrevention(app);
    assert.equal(launchPrivacy(make(), commandLine, false, mac), undefined);
    assert.equal(commandLine.getSwitchValue('enable-features'), '');
    const disabled = commandLine.getSwitchValue('disable-features').split(',');
    for (const feature of ['Other', GPC_FEATURE, 'SafeBrowsing', 'DnsOverHttps']) assert.ok(disabled.includes(feature));
  });

  it('leaves an explicit command-line choice alone', () => {
    seed({ ui: { globalPrivacyControl: true } });
    for (const name of ['enable-features', 'disable-features']) {
      const args = switches({ [name]: 'Other,' + GPC_FEATURE + '<Trial' });
      assert.equal(launchPrivacy(make(), args, false, mac), undefined);
      assert.deepEqual(args.appended, []);
    }
  });

  it('never opts in a provider, container, governed browser, or unverified engine', () => {
    const args = switches();
    seed({ ui: { globalPrivacyControl: true } });
    assert.equal(launchPrivacy(make(), args, true, mac), undefined);
    for (const platform of ['linux', 'win32'] as const)
      assert.equal(launchPrivacy(make(), args, false, { ...mac, platform }), undefined);
    assert.equal(launchPrivacy(make(), args, false, { ...mac, chrome: 'other' }), undefined);
    for (const env of [{ OYA_PROVIDER: 'cloud' }, { OYA_DOCKER: '1' }])
      assert.equal(launchPrivacy(make(env), args, false, mac), undefined);
    seed({ provider: 'hosted', ui: { globalPrivacyControl: true } });
    assert.equal(launchPrivacy(make(), args, false, mac), undefined);
    assert.deepEqual(args.appended, []);
  });

  it('never unseals secrets or changes live configuration before ready', () => {
    seed({ apiKeySealed: 'sealed', ui: { globalPrivacyControl: true } });
    let touched = false;
    const store = new ConfigStore({
      dir: () => dir,
      env: {},
      safe: {
        isEncryptionAvailable: () => {
          touched = true;
          return false;
        },
      },
    });
    assert.equal(launchPrivacy(store, switches(), false, mac), true);
    assert.equal(touched, false);
    assert.equal(store.values.ui, undefined);
  });

  it('does not offer the choice if settings cannot be read safely', () => {
    fs.writeFileSync(path.join(dir, 'config.json'), '{');
    assert.equal(launchPrivacy(make(), switches(), false, mac), undefined);
  });
});
