import { RotateCcw, TriangleAlert } from 'lucide-react';
import type { FallbackProps } from 'react-error-boundary';
import { EmptyState } from './EmptyState.tsx';

/** Deliberately generic: error details are never shown to the operator. */
export function ErrorFallback({ resetErrorBoundary }: FallbackProps) {
  return (
    <section className="panel">
      <EmptyState
        role="alert"
        icon={TriangleAlert}
        title="This panel stopped working"
        detail="The rest of the console is still running."
        action={
          <button type="button" className="button" onClick={resetErrorBoundary}>
            <RotateCcw size={16} aria-hidden="true" />
            Reload panel
          </button>
        }
      />
    </section>
  );
}
