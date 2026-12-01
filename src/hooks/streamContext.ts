import { createContext, useContext } from 'react';
import { useStore } from 'zustand';
import type { StreamState, StreamStore } from '../store/streamStore.ts';
import type { DisplayState, TelemetryEvent } from '../types/event.ts';
import type { Simulator } from '../types/simulator.ts';
import { filterEvents, summarize, type Summary } from '../utils/aggregates.ts';

export interface StreamContextValue {
  readonly store: StreamStore;
  readonly retry: () => void;
  /** Null when connected to a real stream. */
  readonly simulator: Simulator | null;
}

/** Holds a stable value, so providing it never re-renders consumers. */
export const StreamContext = createContext<StreamContextValue | null>(null);

export function useStreamContext(): StreamContextValue {
  const value = useContext(StreamContext);
  if (!value) throw new Error('StreamContext is missing');
  return value;
}

/** Subscribes to one slice. The component re-renders only when that slice changes. */
export function useStream<T>(selector: (state: StreamState) => T): T {
  return useStore(useStreamContext().store, selector);
}

/** Caches one result per view and filter pair, shared by every widget that asks. */
function memoByView<T>(
  compute: (state: StreamState & { view: NonNullable<StreamState['view']> }) => T,
) {
  const cache = new WeakMap<object, { filters: StreamState['filters']; result: T }>();
  return (state: StreamState): T | null => {
    const { view, filters } = state;
    if (!view) return null;
    const hit = cache.get(view);
    if (hit?.filters === filters) return hit.result;
    const result = compute({ ...state, view });
    cache.set(view, { filters, result });
    return result;
  };
}

const selectSummary = memoByView<Summary>(({ view, filters }) =>
  summarize(view.buckets, filters, view.asOf, view.firstDataAt),
);

const selectEvents = memoByView<TelemetryEvent[]>(({ view, filters }) =>
  filterEvents(view.events, filters, view.asOf, view.sources),
);

export const useSummary = (): Summary | null => useStream(selectSummary);

export const useVisibleEvents = (): TelemetryEvent[] | null => useStream(selectEvents);

export const useDisplayState = (): DisplayState =>
  useStream((state) => (state.paused ? 'paused' : state.connection.state));

/** True when the numbers on screen describe the past because the feed is down. */
export const useIsStale = (): boolean =>
  useStream((state) => !state.paused && state.connection.state !== 'live' && state.view !== null);
