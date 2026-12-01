import { createStore, type StoreApi } from 'zustand/vanilla';
import { DEFAULTS, LIMITS, type BufferSize, type FlushInterval } from '../config.ts';
import type { ConnectionStatus, Filters, TelemetryEvent } from '../types/event.ts';
import {
  addToBuckets,
  cloneBuckets,
  OTHER_SOURCE,
  pruneBuckets,
  type Buckets,
} from '../utils/aggregates.ts';
import { DEFAULT_FILTERS } from '../utils/filters.ts';
import { RingBuffer } from '../utils/ringBuffer.ts';
import { parseMessage } from '../utils/validate.ts';

/** What the widgets draw. While paused this is a detached copy. */
export interface DataView {
  readonly version: number;
  /** The moment the numbers describe. It stops advancing when the feed is not live. */
  readonly asOf: number;
  readonly firstDataAt: number;
  /** Newest first. */
  readonly events: readonly TelemetryEvent[];
  readonly buckets: Buckets;
  readonly sources: ReadonlySet<string>;
  readonly hasOtherSources: boolean;
  readonly acceptedTotal: number;
}

export interface Diagnostics {
  readonly received: number;
  readonly accepted: number;
  readonly rejected: number;
  /** Discarded because the queue was full. */
  readonly discarded: number;
  readonly lastDiscardedAt: number | null;
  readonly duplicates: number;
  readonly expired: number;
  readonly queueDepth: number;
  readonly buffered: number;
  readonly updates: number;
  readonly reconnects: number;
}

export interface Settings {
  readonly bufferSize: BufferSize;
  readonly flushIntervalMs: FlushInterval;
}

export interface StreamState {
  readonly connection: ConnectionStatus;
  readonly filters: Filters;
  readonly settings: Settings;
  readonly paused: boolean;
  /** Null until the first connection has opened. */
  readonly view: DataView | null;
  readonly pausedAt: number | null;
  readonly newWhilePaused: number;
  readonly lastMessageAt: number | null;
  readonly diagnostics: Diagnostics;
}

export interface StreamStore extends Pick<
  StoreApi<StreamState>,
  'getState' | 'getInitialState' | 'subscribe'
> {
  setConnection: (status: ConnectionStatus) => void;
  /** Cheap by design: it only queues. All parsing happens in `flush`. */
  ingest: (data: unknown) => void;
  flush: () => void;
  pause: () => void;
  resume: () => void;
  setFilters: (changes: Partial<Filters>) => void;
  setSettings: (changes: Partial<Settings>) => void;
}

const EMPTY_DIAGNOSTICS: Diagnostics = {
  received: 0,
  accepted: 0,
  rejected: 0,
  discarded: 0,
  lastDiscardedAt: null,
  duplicates: 0,
  expired: 0,
  queueDepth: 0,
  buffered: 0,
  updates: 0,
  reconnects: 0,
};

export function createStreamStore(
  initialFilters: Filters = DEFAULT_FILTERS,
  now: () => number = () => Date.now(),
): StreamStore {
  const store = createStore<StreamState>()(() => ({
    connection: { state: 'connecting', attempt: 0, retryAt: null, errorCode: null },
    filters: initialFilters,
    settings: { bufferSize: DEFAULTS.bufferSize, flushIntervalMs: DEFAULTS.flushIntervalMs },
    paused: false,
    view: null,
    pausedAt: null,
    newWhilePaused: 0,
    lastMessageAt: null,
    diagnostics: EMPTY_DIAGNOSTICS,
  }));

  // High-frequency data is kept outside reactive state and published in batches.
  const queue = new RingBuffer<string>(LIMITS.queueCapacity);
  let queuedChars = 0;
  const events = new RingBuffer<TelemetryEvent>(DEFAULTS.bufferSize);
  const ids = new Set<string>();
  const buckets: Buckets = new Map();
  const sources = new Set<string>();
  let hasOtherSources = false;
  let firstDataAt: number | null = null;
  let lastMessageAt: number | null = null;
  const counters: { -readonly [Key in keyof Diagnostics]: Diagnostics[Key] } = {
    ...EMPTY_DIAGNOSTICS,
  };
  let liveView: DataView | null = null;
  let version = 0;
  /** Set when data or the connection changed and a new view is due. */
  let dirty = false;

  function discardOldest(): void {
    queuedChars -= queue.shift()?.length ?? 0;
    counters.discarded += 1;
    counters.lastDiscardedAt = now();
  }

  function accept(event: TelemetryEvent, time: number): void {
    if (event.timestamp <= time - LIMITS.retentionSeconds * 1000) {
      counters.expired += 1;
      return;
    }
    if (ids.has(event.id)) {
      counters.duplicates += 1;
      return;
    }
    let sourceKey = event.source;
    if (!sources.has(sourceKey)) {
      if (sources.size < LIMITS.maxSources && sourceKey !== OTHER_SOURCE) {
        sources.add(sourceKey);
      } else {
        sourceKey = OTHER_SOURCE;
        hasOtherSources = true;
      }
    }
    ids.add(event.id);
    const evicted = events.push(event);
    if (evicted) ids.delete(evicted.id);
    addToBuckets(buckets, event, sourceKey);
    firstDataAt = Math.min(firstDataAt ?? event.timestamp, event.timestamp);
    counters.accepted += 1;
    dirty = true;
  }

  function buildView(asOf: number): DataView {
    version += 1;
    return {
      version,
      asOf,
      firstDataAt: firstDataAt ?? asOf,
      events: events.toArrayNewestFirst(),
      buckets,
      sources: new Set(sources),
      hasOtherSources,
      acceptedTotal: counters.accepted,
    };
  }

  function diagnostics(): Diagnostics {
    return { ...counters, queueDepth: queue.size, buffered: events.size };
  }

  function flush(): void {
    const time = now();
    for (let item = queue.shift(); item !== undefined; item = queue.shift()) {
      const result = parseMessage(item, time);
      if (!result.ok) counters.rejected += 1;
      else if (result.message.type === 'event') accept(result.message.event, time);
    }
    queuedChars = 0;

    const { connection, paused } = store.getState();
    const live = connection.state === 'live';
    // Retention follows the data clock, so a long outage cannot erase the last known data.
    pruneBuckets(buckets, live || liveView === null ? time : liveView.asOf);
    // While live the window slides each second even if no new data arrived.
    const secondPassed =
      live && liveView !== null && Math.floor(time / 1000) !== Math.floor(liveView.asOf / 1000);
    if (dirty || secondPassed || (live && liveView === null)) {
      // Without a live feed the clock holds, so old data is never shown as zero activity.
      liveView = buildView(live || liveView === null ? time : liveView.asOf);
      dirty = false;
      counters.updates += 1;
    }

    const previous = store.getState();
    const next = diagnostics();
    const unchanged =
      (paused || previous.view === liveView) &&
      previous.lastMessageAt === lastMessageAt &&
      previous.diagnostics.received === next.received &&
      previous.diagnostics.queueDepth === next.queueDepth;
    if (unchanged) return;

    store.setState({
      lastMessageAt,
      diagnostics: next,
      ...(paused
        ? { newWhilePaused: counters.accepted - (previous.view?.acceptedTotal ?? 0) }
        : { view: liveView }),
    });
  }

  return {
    getState: store.getState,
    getInitialState: store.getInitialState,
    subscribe: store.subscribe,
    flush,
    ingest: (data) => {
      counters.received += 1;
      lastMessageAt = now();
      // Binary and oversized messages are never held, only counted.
      if (typeof data !== 'string' || data.length > LIMITS.maxMessageChars) {
        counters.rejected += 1;
        return;
      }
      if (queue.size === queue.capacity) discardOldest();
      queue.push(data);
      queuedChars += data.length;
      while (queuedChars > LIMITS.queueMaxChars) discardOldest();
    },
    setConnection: (connection) => {
      const previous = store.getState().connection;
      // Publish what arrived before a drop while the previous state still applies.
      if (previous.state === 'live' && connection.state !== 'live') flush();
      if (connection.state === 'reconnecting' && connection.attempt > previous.attempt) {
        counters.reconnects += 1;
      }
      store.setState({ connection, diagnostics: diagnostics() });
      if (connection.state === 'live' && previous.state !== 'live') {
        dirty = true;
        flush();
      }
    },
    pause: () => {
      const { paused, view } = store.getState();
      if (paused || !view) return;
      store.setState({
        paused: true,
        pausedAt: now(),
        newWhilePaused: counters.accepted - view.acceptedTotal,
        view: { ...view, buckets: cloneBuckets(view.buckets) },
      });
    },
    resume: () => {
      if (!store.getState().paused) return;
      store.setState({ paused: false, pausedAt: null, newWhilePaused: 0, view: liveView });
      flush();
    },
    setFilters: (changes) => {
      store.setState((state) => ({ filters: { ...state.filters, ...changes } }));
    },
    setSettings: (changes) => {
      const settings = { ...store.getState().settings, ...changes };
      if (settings.bufferSize !== events.capacity) {
        for (const dropped of events.resize(settings.bufferSize)) ids.delete(dropped.id);
        dirty = true;
      }
      store.setState({ settings });
      flush();
    },
  };
}
