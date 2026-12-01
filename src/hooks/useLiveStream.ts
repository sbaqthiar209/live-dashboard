import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { STREAM_URL } from '../config.ts';
import { createSimulator, type SimulatorHandle } from '../services/simulator.ts';
import { StreamClient } from '../services/streamClient.ts';
import type { TransportFactory } from '../services/transport.ts';
import { createWebSocketTransport } from '../services/webSocketTransport.ts';
import { createStreamStore } from '../store/streamStore.ts';
import { filtersFromSearch, filtersToSearch } from '../utils/filters.ts';
import type { StreamContextValue } from './streamContext.ts';

interface Source {
  transport: TransportFactory;
  simulator: SimulatorHandle | null;
}

function createSource(): Source {
  if (STREAM_URL) {
    return { transport: createWebSocketTransport({ url: STREAM_URL }), simulator: null };
  }
  const simulator = createSimulator();
  return { transport: simulator.transport, simulator };
}

/** Wires the data source to the store and owns every timer and listener. */
export function useLiveStream(): StreamContextValue {
  const [store] = useState(() => createStreamStore(filtersFromSearch(window.location.search)));
  const [source] = useState(createSource);
  const clientRef = useRef<StreamClient | null>(null);

  useEffect(() => {
    const client = new StreamClient({
      createTransport: source.transport,
      onStatus: store.setConnection,
      onMessage: store.ingest,
    });
    clientRef.current = client;

    let interval = store.getState().settings.flushIntervalMs;
    let timer = setInterval(store.flush, interval);

    const unsubscribe = store.subscribe((state, previous) => {
      if (state.settings.flushIntervalMs !== interval) {
        interval = state.settings.flushIntervalMs;
        clearInterval(timer);
        timer = setInterval(store.flush, interval);
      }
      if (state.filters !== previous.filters) {
        const url = `${window.location.pathname}${filtersToSearch(state.filters)}`;
        window.history.replaceState(null, '', url);
      }
    });

    const onOnline = () => client.reconnectNow();
    const onVisible = () => {
      if (!document.hidden) store.flush();
    };
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisible);
    client.start();

    return () => {
      client.stop();
      clientRef.current = null;
      clearInterval(timer);
      unsubscribe();
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [store, source]);

  const retry = useCallback(() => clientRef.current?.retry(), []);

  return useMemo(() => ({ store, retry, simulator: source.simulator }), [store, retry, source]);
}
