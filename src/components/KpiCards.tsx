import { Gauge, Layers, type LucideIcon } from 'lucide-react';
import { memo, useCallback } from 'react';
import { useIsStale, useStream, useStreamContext, useSummary } from '../hooks/streamContext.ts';
import { SEVERITIES, type Severity } from '../types/event.ts';
import { capitalize, formatCount, formatRate, NOT_AVAILABLE } from '../utils/helpers.ts';
import { SEVERITY_ICONS } from './severity.ts';

interface CardProps {
  icon: LucideIcon;
  label: string;
  value: string;
  note: string;
}

const MetricCard = memo(function MetricCard({ icon: Icon, label, value, note }: CardProps) {
  return (
    <div className="kpi" data-testid={`kpi-${label}`}>
      <span className="kpi-label">
        <Icon size={16} aria-hidden="true" />
        {label}
      </span>
      <span className="kpi-value">{value}</span>
      <span className="kpi-note">{note}</span>
    </div>
  );
});

interface SeverityCardProps {
  severity: Severity;
  count: number;
  share: number;
  selected: boolean;
  onToggle: (severity: Severity) => void;
}

const SeverityCard = memo(function SeverityCard({
  severity,
  count,
  share,
  selected,
  onToggle,
}: SeverityCardProps) {
  const Icon = SEVERITY_ICONS[severity];
  const label = capitalize(severity);
  return (
    <button
      type="button"
      className={`kpi kpi-severity severity-${severity}`}
      aria-pressed={selected}
      onClick={() => onToggle(severity)}
      data-testid={`kpi-${label}`}
    >
      <span className="kpi-label">
        <Icon size={16} aria-hidden="true" />
        {label}
      </span>
      <span className="kpi-value">{formatCount(count)}</span>
      <span className="kpi-note">{selected ? 'Filtering by this' : `${share}% of events`}</span>
    </button>
  );
});

export function KpiCards() {
  const { store } = useStreamContext();
  const summary = useSummary();
  const stale = useIsStale();
  const selected = useStream((s) => s.filters.severity);
  const windowSeconds = useStream((s) => s.filters.windowSeconds);
  const state = useStream((s) => s.connection.state);
  const paused = useStream((s) => s.paused);
  const toggle = useCallback(
    (value: Severity) =>
      store.setFilters({ severity: store.getState().filters.severity === value ? 'all' : value }),
    [store],
  );
  if (!summary) return null;

  const allLevels = SEVERITIES.reduce((sum, s) => sum + summary.bySeverity[s], 0);
  const rateKnown = paused || state === 'live';

  return (
    <section className={stale ? 'kpis stale' : 'kpis'} aria-label="Summary">
      <MetricCard
        icon={Layers}
        label="Events"
        value={formatCount(summary.total)}
        note={
          selected === 'all'
            ? `Last ${windowSeconds / 60} min`
            : `${capitalize(selected)} only, last ${windowSeconds / 60} min`
        }
      />
      <MetricCard
        icon={Gauge}
        label="Events per second"
        value={rateKnown ? formatRate(summary.rate) : NOT_AVAILABLE}
        note={rateKnown ? 'Recent average' : 'Feed is not live'}
      />
      {SEVERITIES.map((severity) => (
        <SeverityCard
          key={severity}
          severity={severity}
          count={summary.bySeverity[severity]}
          share={allLevels ? Math.round((summary.bySeverity[severity] / allLevels) * 100) : 0}
          selected={selected === severity}
          onToggle={toggle}
        />
      ))}
    </section>
  );
}
