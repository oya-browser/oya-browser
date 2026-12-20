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
export function KeelMetrics({ data }: { /** Measurements for one source. */ data: KeelSnapshot }) {
  const usage = data.usage;
  const steps = usage.reports ? usage.steps : null;
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Kpi
        label="Reported steps · 30 days"
        value={<Measurement value={steps} text={steps === null ? '—' : keelCount(steps)} />}
        sub={usage.reports ? `Daily reports · ${keelCount(usage.reports)}` : 'No daily reports'}
      />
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
      <Kpi
        label="Installations reporting · 7 days"
        value={keelCount(data.installs.active)}
        sub={`${keelTotal(data.installs.total, 'installation')} seen in total.`}
      />
    </div>
  );
}
