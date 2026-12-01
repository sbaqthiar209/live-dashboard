import { useVirtualizer } from '@tanstack/react-virtual';
import { ArrowUp, Download, FilterX, Radio, SearchX } from 'lucide-react';
import {
  lazy,
  memo,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { ErrorBoundary } from 'react-error-boundary';
import {
  useIsStale,
  useStream,
  useStreamContext,
  useSummary,
  useVisibleEvents,
} from '../hooks/streamContext.ts';
import { useMediaQuery } from '../hooks/useMediaQuery.ts';
import type { TelemetryEvent } from '../types/event.ts';
import { CLEARED_FILTERS, hasActiveFilters } from '../utils/filters.ts';
import { downloadCsv, eventsToCsv } from '../utils/csv.ts';
import { capitalize, formatClock, formatCount } from '../utils/helpers.ts';
import { EmptyState } from './EmptyState.tsx';
import { ErrorFallback } from './ErrorFallback.tsx';
import { SEVERITY_ICONS } from './severity.ts';

// Loaded when first needed.
const EventDetail = lazy(() =>
  import('./EventDetail.tsx').then((module) => ({ default: module.EventDetail })),
);

const ROW_WIDE = 44;
const ROW_COMPACT = 68;

interface RowProps {
  event: TelemetryEvent;
  onOpen: (event: TelemetryEvent) => void;
}

const EventRow = memo(function EventRow({ event, onOpen }: RowProps) {
  const Icon = SEVERITY_ICONS[event.severity];
  return (
    <button
      type="button"
      className={`row severity-${event.severity}`}
      onClick={() => onOpen(event)}
    >
      <span className="cell-time">{formatClock(event.timestamp)}</span>
      <span className="cell-severity">
        <Icon size={16} aria-hidden="true" />
        {capitalize(event.severity)}
      </span>
      <span className="cell-source">{event.source}</span>
      <span className="cell-entity">{event.entityId}</span>
      <span className="cell-status">{capitalize(event.status)}</span>
      <span className="cell-message">{event.message}</span>
    </button>
  );
});

function VirtualRows({ events, onOpen }: { events: TelemetryEvent[]; onOpen: RowProps['onOpen'] }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const compact = useMediaQuery('(max-width: 859px)');
  const rowHeight = compact ? ROW_COMPACT : ROW_WIDE;
  const filters = useStream((s) => s.filters);
  const [away, setAway] = useState(false);
  /** Newest event the operator had in view when they scrolled away from the top. */
  const [seenId, setSeenId] = useState<string | null>(null);
  const topIdRef = useRef<string | null>(null);

  const virtualizer = useVirtualizer({
    count: events.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => rowHeight,
    getItemKey: (index) => events[index]?.id ?? index,
    overscan: 6,
  });

  useEffect(() => virtualizer.measure(), [virtualizer, rowHeight]);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    topIdRef.current = null;
  }, [filters]);

  // New rows arrive above. Shift the scroll position so the rows being read stay still.
  useLayoutEffect(() => {
    const element = scrollRef.current;
    const previousTop = topIdRef.current;
    topIdRef.current = events[0]?.id ?? null;
    if (!element || previousTop === null || element.scrollTop < rowHeight / 2) return;
    const added = events.findIndex((event) => event.id === previousTop);
    if (added > 0) element.scrollTop += added * rowHeight;
  }, [events, rowHeight]);

  const onScroll = () => {
    const isAway = (scrollRef.current?.scrollTop ?? 0) >= rowHeight / 2;
    if (isAway === away) return;
    setAway(isAway);
    setSeenId(isAway ? (events[0]?.id ?? null) : null);
  };

  const unseen =
    away && seenId
      ? Math.max(
          0,
          events.findIndex((e) => e.id === seenId),
        )
      : 0;

  return (
    <div className="feed-body">
      {away && (
        <button
          type="button"
          className="button jump"
          onClick={() => scrollRef.current?.scrollTo({ top: 0 })}
        >
          <ArrowUp size={16} aria-hidden="true" />
          {unseen > 0 ? `${formatCount(unseen)} new events` : 'Back to latest'}
        </button>
      )}
      <div
        ref={scrollRef}
        className="feed-scroll"
        onScroll={onScroll}
        tabIndex={0}
        role="region"
        aria-label="Event rows"
      >
        <ul style={{ height: virtualizer.getTotalSize() }}>
          {virtualizer.getVirtualItems().map((item) => {
            const event = events[item.index];
            if (!event) return null;
            return (
              <li
                key={item.key}
                style={{ height: item.size, transform: `translateY(${item.start}px)` }}
                aria-setsize={events.length}
                aria-posinset={item.index + 1}
              >
                <EventRow event={event} onOpen={onOpen} />
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

export function EventsList() {
  const { store } = useStreamContext();
  const events = useVisibleEvents();
  const total = useSummary()?.total ?? 0;
  const filtered = useStream((s) => hasActiveFilters(s.filters));
  const severity = useStream((s) => s.filters.severity);
  const live = useStream((s) => s.connection.state === 'live');
  const stale = useIsStale();
  const [selected, setSelected] = useState<TelemetryEvent | null>(null);
  const close = useCallback(() => setSelected(null), []);
  if (!events) return null;

  let body;
  if (events.length > 0) {
    body = (
      <>
        <div className="row row-head" aria-hidden="true">
          <span>Time</span>
          <span>Severity</span>
          <span>Source</span>
          <span>Entity</span>
          <span>Status</span>
          <span>Message</span>
        </div>
        <VirtualRows events={events} onOpen={setSelected} />
      </>
    );
  } else if (total > 0) {
    body = (
      <EmptyState
        icon={SearchX}
        title="Matching events are no longer in the list"
        detail="The totals still count them. Increase the number of rows kept in settings to see more."
      />
    );
  } else if (filtered) {
    body = (
      <EmptyState
        icon={SearchX}
        title={
          severity === 'all'
            ? 'No events match these filters'
            : `No matching ${severity} events in this window`
        }
        detail="Other events may be hidden. Clear the filters or widen the time window."
        action={
          <button
            type="button"
            className="button"
            onClick={() => store.setFilters(CLEARED_FILTERS)}
          >
            <FilterX size={16} aria-hidden="true" />
            Clear filters
          </button>
        }
      />
    );
  } else {
    body = (
      <EmptyState
        icon={Radio}
        title={live ? 'Connected. Waiting for events.' : 'No events received'}
        detail="New events appear here as they arrive."
      />
    );
  }

  return (
    <section className={stale ? 'panel feed stale' : 'panel feed'} aria-labelledby="feed-title">
      <div className="panel-head">
        <h2 id="feed-title">Live events</h2>
        <p className="panel-note" data-testid="feed-count">
          {events.length < total
            ? `Showing the latest ${formatCount(events.length)} of ${formatCount(total)} matching events`
            : `${formatCount(events.length)} matching events`}
        </p>
        <button
          type="button"
          className="button"
          disabled={events.length === 0}
          onClick={() => downloadCsv('events.csv', eventsToCsv(events))}
        >
          <Download size={16} aria-hidden="true" />
          Export CSV
        </button>
      </div>
      {body}
      {selected && (
        <ErrorBoundary FallbackComponent={ErrorFallback}>
          <Suspense fallback={null}>
            <EventDetail event={selected} onClose={close} />
          </Suspense>
        </ErrorBoundary>
      )}
    </section>
  );
}
