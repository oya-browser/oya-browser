/** Keel's four headline measurements keep reporting coverage beside every measured total. */
import { Kpi } from './parts';
import { coverageText, keelCount, keelTotal, measuredLabel, runtimeText } from './keel-model';
import type { KeelSnapshot } from './keel-types';

/** Accessible missing values remain distinct from a measured zero. */
export function Measurement({
  value,
  text,
}: {
  /** Measurement, or unavailable. */ value: number | null;
  /** Visible value. */ text: string;
}) {
  return <span aria-label={measuredLabel(value, text)}>{text}</span>;
}

/** Existing admin headline tiles, with reporting and usage windows in their labels. */
export function KeelMetrics({
  data,
  desktop = false,
}: {
  /** Independent Keel snapshot. */ data: KeelSnapshot;
  /** Show voluntary usage rather than the former license measure. */ desktop?: boolean;
}) {
  const usage = data.usage;
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Kpi
        label={desktop ? 'Participating desktop installations · 7 days' : 'Active installs · 7 days'}
        value={keelCount(data.installs.active)}
        sub={
          desktop
            ? `All-time participation · ${keelCount(data.installs.total)}`
            : `${keelTotal(data.installs.total, 'installation')} seen in total.`
        }
      />
      <ActivityMetric data={data} desktop={desktop} />
      <Kpi
        label="Agent runtime · 30 days"
        value={<Measurement value={usage.runtime_ms} text={runtimeText(usage.runtime_ms)} />}
        sub={coverageText(usage.runtime_reports, usage.reports)}
      />
      <Kpi
        label="Active projects · 30 days"
        value={<Measurement value={usage.projects} text={usage.projects === null ? '—' : keelCount(usage.projects)} />}
        sub={
          <>
            <span className="block">{coverageText(usage.project_reports, usage.reports)}</span>
            <span>The same repository on two installs counts twice.</span>
          </>
        }
      />
    </div>
  );
}

/** Keep historical license counts out of the opt-in activity summary. */
function ActivityMetric({
  data,
  desktop,
}: {
  /** Snapshot. */ data: KeelSnapshot;
  /** Voluntary cohort. */ desktop: boolean;
}) {
  const usage = data.usage;
  return desktop ? (
    <Kpi
      label="Agent steps · 30 days"
      value={
        <Measurement value={usage.reports ? usage.steps : null} text={usage.reports ? keelCount(usage.steps) : '—'} />
      }
      sub={usage.reports ? `Daily reports · ${keelCount(usage.reports)}` : 'No daily reports'}
    />
  ) : (
    <Kpi
      label="Reported license IDs · 7 days"
      value={keelCount(data.licenses.total)}
      sub="Reported IDs, not issued keys."
    />
  );
}
