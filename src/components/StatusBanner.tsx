import { CircleAlert, CirclePause, Layers, RefreshCw } from 'lucide-react';
import { useStream, useStreamContext } from '../hooks/streamContext.ts';
import { formatClock, formatCount } from '../utils/helpers.ts';

function PausedBanner() {
  const { store } = useStreamContext();
  const pausedAt = useStream((s) => s.pausedAt);
  const added = useStream((s) => s.newWhilePaused);
  const connection = useStream((s) => s.connection.state);
  if (pausedAt === null) return null;

  return (
    <div className="banner banner-paused">
      <CirclePause size={18} aria-hidden="true" />
      <p>
        <strong>Paused at {formatClock(pausedAt)}.</strong> {formatCount(added)} new events since.
        {connection !== 'live' && ` The feed is currently ${connection}.`}
      </p>
      <button type="button" className="button" onClick={store.resume}>
        Show latest
      </button>
    </div>
  );
}

function FeedBanner() {
  const { retry } = useStreamContext();
  const state = useStream((s) => s.connection.state);
  const asOf = useStream((s) => s.view?.asOf ?? null);
  if (asOf === null || state === 'live') return null;

  const failed = state === 'error';
  const Icon = failed ? CircleAlert : RefreshCw;

  return (
    <div className={`banner ${failed ? 'banner-error' : 'banner-warning'}`} role="alert">
      <Icon size={18} aria-hidden="true" />
      <p>
        <strong>
          {failed ? 'The live feed is unavailable.' : 'Connection lost. Reconnecting.'}
        </strong>{' '}
        Showing the last data received, as of {formatClock(asOf)}.
      </p>
      <button type="button" className="button" onClick={retry}>
        Retry now
      </button>
    </div>
  );
}

/** Shown while the selected window still covers a moment when events were discarded. */
function OverloadNotice() {
  const discarded = useStream((s) => s.diagnostics.discarded);
  const affectsView = useStream(
    (s) =>
      s.view !== null &&
      s.diagnostics.lastDiscardedAt !== null &&
      s.view.asOf - s.diagnostics.lastDiscardedAt < s.filters.windowSeconds * 1000,
  );
  if (!affectsView) return null;
  return (
    <div className="banner banner-warning">
      <Layers size={18} aria-hidden="true" />
      <p>
        <strong>High load.</strong> Some events in this window were discarded to keep the console
        responsive, so totals are lower than what the source sent. {formatCount(discarded)}{' '}
        discarded since opening.
      </p>
    </div>
  );
}

export function StatusBanner() {
  const paused = useStream((s) => s.paused);
  return (
    <>
      {paused ? <PausedBanner /> : <FeedBanner />}
      <OverloadNotice />
    </>
  );
}
