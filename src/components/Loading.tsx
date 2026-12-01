import { LoaderCircle } from 'lucide-react';

/** Shows the final layout shape without any numbers that could pass for telemetry. */
export function Loading() {
  return (
    <div className="loading" role="status">
      <p className="loading-label">
        <LoaderCircle className="spin" size={18} aria-hidden="true" />
        Connecting to the live feed
      </p>
      <div className="kpis" aria-hidden="true">
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className="kpi skeleton" />
        ))}
      </div>
      <div className="panel skeleton skeleton-chart" aria-hidden="true" />
      <div className="panel skeleton skeleton-feed" aria-hidden="true" />
    </div>
  );
}
