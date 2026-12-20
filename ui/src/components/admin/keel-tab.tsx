/** Independent Keel reporting view: local failures never erase navigation or a previous successful snapshot. */
'use client';
import { useAuth } from '@/components/auth-provider';
import { useKeel } from './use-keel';
import { KeelMetrics } from './keel-metrics';
import { KeelCharts } from './keel-charts';
import { KeelInstallations, KeelLicenses, reportTime } from './keel-tables';
import { Fold } from './parts';
import { keelSources, keelTotal, measurementNote } from './keel-model';
import type { KeelSnapshot } from './keel-types';

/** Refresh preserves focus and exposes its current purpose to assistive technology. */
function Refresh({
  loading,
  error,
  refresh,
}: {
  /** Request pending. */ loading: boolean;
  /** Last failure. */ error: string;
  /** Starts a fresh request. */ refresh: () => void;
}) {
  return (
    <button
      type="button"
      onClick={loading ? undefined : refresh}
      aria-disabled={loading}
      aria-label={error ? 'Retry Keel usage' : 'Refresh Keel usage'}
      className="min-h-11 rounded-md border border-border-control px-4 text-sm text-text hover:bg-bg-card focus-visible:ring-2 focus-visible:ring-accent aria-disabled:opacity-70"
    >
      {loading ? 'Refreshing…' : error ? 'Retry' : 'Refresh'}
    </button>
  );
}

/** Loading placeholders mirror the final four-headline layout without invented values. */
function Loading() {
  return (
    <div role="status" className="flex flex-col gap-3">
      <p className="text-sm text-text-muted">Loading Keel usage…</p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-hidden="true">
        {['steps', 'runtime', 'projects', 'installs'].map((name) => (
          <div key={name} className="h-36 rounded-lg border border-border bg-bg-card" />
        ))}
      </div>
    </div>
  );
}

/** Check-ins describe installation presence, even before a sender has reported a complete day. */
function Coverage({
  data,
  desktop,
}: {
  /** Only reports from the named source. */ data: KeelSnapshot;
  /** Distinguishes voluntary reports from older clients. */ desktop: boolean;
}) {
  const covered = data.days.filter((day) => day.reports > 0).length;
  const empty = desktop ? 'No participating desktops have reported yet.' : 'No reports received yet.';
  return (
    <div className="space-y-1 text-sm text-text-muted">
      {!data.installs.total && <p>{empty}</p>}
      {!!data.installs.total && !data.usage.reports && <p>No daily reports in this period.</p>}
      {!!data.installs.total && !data.installs.active && <p>No reports received in the last 7 days.</p>}
      <p>
        {covered} of {data.period.days} days with reports · {data.period.from} to {data.period.to} UTC.{' '}
        {data.usage.reports > 0 && measurementNote(data.usage)}
      </p>
      <p className="text-xs">
        {desktop ? 'Latest desktop receipt' : 'Latest receipt'} · {reportTime(data.latest_report)}
      </p>
    </div>
  );
}

/** Preserve the exact installation and historical license lists without burying the next source below them. */
function Details({
  data,
  desktop,
}: {
  /** Snapshot whose identities belong in the disclosure. */ data: KeelSnapshot;
  /** Opt-in reports carry no license. */ desktop: boolean;
}) {
  if (desktop && !data.installs.total) return null;
  const ids = keelTotal(data.licenses.total, 'reported ID');
  return (
    <Fold label={desktop ? 'Installation details' : `Installation details · ${ids} in the last 7 days`}>
      <div className="flex min-w-0 flex-col gap-4">
        <KeelInstallations data={data} desktop={desktop} />
        {!desktop && (
          <>
            <p className="text-xs text-text-muted">
              These IDs come from reporting installations. Issuance is unverified.
            </p>
            <KeelLicenses data={data} />
          </>
        )}
      </div>
    </Fold>
  );
}

/** Stable source keys keep each expanded table attached to its own data when the reporting order changes. */
function Activity({ data }: { /** Staff snapshot. */ data: KeelSnapshot }) {
  return (
    <>
      {keelSources(data).map(({ title, data: source, desktop }) => (
        <section key={title} aria-label={title} className="flex min-w-0 flex-col gap-4 border-t border-border pt-4">
          <h3 className="text-base font-semibold text-text">{title}</h3>
          <KeelMetrics data={source} />
          <Coverage data={source} desktop={desktop} />
          {source.usage.reports > 0 && <KeelCharts data={source} legacy={!desktop} />}
          {desktop ? (
            <p className="max-w-prose text-sm text-text-muted">
              Activity starts on the next full UTC day after opt-in under Settings → Preferences → Privacy. Steps count
              distinct tool requests, including declined commands.
            </p>
          ) : data.legacy && data.desktop ? (
            <p className="max-w-prose text-sm text-text-muted">
              These reports lack the desktop opt-in marker. An installation can appear in both groups.
            </p>
          ) : null}
          <Details data={source} desktop={desktop} />
        </section>
      ))}
    </>
  );
}

/** Opening this tab starts its own guarded request independently of overview and billing. */
export function KeelView({ state }: { /** Independent protected feed. */ state: ReturnType<typeof useKeel> }) {
  return (
    <div
      className="flex flex-col gap-6 [&_span.font-medium]:text-xs [&_h2+span]:text-xs [&_thead]:text-xs [&_summary]:min-h-11"
      aria-busy={state.loading}
    >
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-display text-xl text-text">Keel</h2>
          <p className="text-sm text-text-muted">Usage across completed UTC days. Check-ins confirm presence only.</p>
        </div>
        <Refresh {...state} />
      </div>
      <p role="status" aria-live="polite" className="text-xs text-text-dim">
        {state.snapshot ? `Updated ${reportTime(state.snapshot.generated_at)}` : ''}
      </p>
      {state.error && (
        <p role="alert" className="text-sm text-red">
          {state.snapshot
            ? `Couldn’t refresh. Showing data updated ${reportTime(state.snapshot.generated_at)}.`
            : 'Keel usage could not be loaded.'}{' '}
          {state.error}
        </p>
      )}
      {!state.snapshot && state.loading ? <Loading /> : state.snapshot && <Activity data={state.snapshot} />}
    </div>
  );
}

/** Standalone tab callers own the same credential-scoped request behavior. */
export function KeelTab() {
  const { token } = useAuth();
  return <KeelView state={useKeel(token)} />;
}
