import { CircleAlert, RotateCcw } from 'lucide-react';
import { lazy, Suspense, useCallback, useState, type ComponentType } from 'react';
import { ErrorBoundary } from 'react-error-boundary';
import { useStream, useStreamContext } from '../hooks/streamContext.ts';
import { ConnectionBar } from './ConnectionBar.tsx';
import { EmptyState } from './EmptyState.tsx';
import { ErrorFallback } from './ErrorFallback.tsx';
import { EventsList } from './EventsList.tsx';
import { FilterControls } from './FilterControls.tsx';
import { KpiCards } from './KpiCards.tsx';
import { Loading } from './Loading.tsx';
import { StatusBanner } from './StatusBanner.tsx';

// The chart library and the settings panel load separately from the first screen.
const LiveChart = lazy(() =>
  import('./LiveChart.tsx').then((module) => ({ default: module.LiveChart })),
);
const DiagnosticsPanel = lazy(() =>
  import('./DiagnosticsPanel.tsx').then((module) => ({ default: module.DiagnosticsPanel })),
);

const WIDGETS: [string, ComponentType][] = [
  ['kpis', KpiCards],
  ['chart', LiveChart],
  ['events', EventsList],
];

function Content() {
  const { retry } = useStreamContext();
  const hasData = useStream((s) => s.view !== null);
  const failed = useStream((s) => s.connection.state === 'error');

  if (!hasData) {
    return failed ? (
      <section className="panel">
        <EmptyState
          role="alert"
          icon={CircleAlert}
          title="Could not connect to the live feed"
          detail="Check your network, then try again. No data has been received."
          action={
            <button type="button" className="button button-primary" onClick={retry}>
              <RotateCcw size={16} aria-hidden="true" />
              Retry
            </button>
          }
        />
      </section>
    ) : (
      <Loading />
    );
  }

  return (
    <>
      <FilterControls />
      <StatusBanner />
      {WIDGETS.map(([key, Widget]) => (
        <ErrorBoundary key={key} FallbackComponent={ErrorFallback}>
          <Suspense fallback={<div className="panel skeleton skeleton-chart" aria-hidden="true" />}>
            <Widget />
          </Suspense>
        </ErrorBoundary>
      ))}
    </>
  );
}

export function Dashboard() {
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const open = useCallback(() => setDiagnosticsOpen(true), []);
  const close = useCallback(() => setDiagnosticsOpen(false), []);

  return (
    <>
      <ConnectionBar onOpenDiagnostics={open} />
      <main className="main">
        <Content />
      </main>
      {diagnosticsOpen && (
        <ErrorBoundary FallbackComponent={ErrorFallback}>
          <Suspense fallback={null}>
            <DiagnosticsPanel onClose={close} />
          </Suspense>
        </ErrorBoundary>
      )}
    </>
  );
}
