import { beforeEach, describe, expect, it } from 'vitest';
import { LIMITS } from '../../src/config.ts';
import { createStreamStore, type StreamStore } from '../../src/store/streamStore.ts';
import type { ConnectionState } from '../../src/types/event.ts';
import { summarize } from '../../src/utils/aggregates.ts';
import { DEFAULT_FILTERS } from '../../src/utils/filters.ts';
import { NOW, raw } from './factory.ts';

let time = NOW;
let store: StreamStore;

const connect = (state: ConnectionState, attempt = 0) =>
  store.setConnection({ state, attempt, retryAt: null, errorCode: null });
const send = (overrides: Record<string, unknown> = {}) =>
  store.ingest(raw({ timestamp: time, ...overrides }));
const total = () => {
  const { view, filters } = store.getState();
  return view ? summarize(view.buckets, filters, view.asOf, view.firstDataAt).total : 0;
};

beforeEach(() => {
  time = NOW;
  store = createStreamStore({ ...DEFAULT_FILTERS, severity: 'all' }, () => time);
});

describe('batching', () => {
  it('shows nothing before the first connection', () => {
    store.flush();
    expect(store.getState().view).toBeNull();
  });

  it('shows an empty view once connected', () => {
    connect('live');
    expect(store.getState().view?.events).toEqual([]);
  });

  it('publishes many messages as one update', () => {
    connect('live');
    let updates = 0;
    store.subscribe(() => (updates += 1));
    for (let i = 0; i < 500; i += 1) send();
    expect(updates).toBe(0);
    store.flush();
    expect(updates).toBe(1);
    expect(total()).toBe(500);
  });

  it('does not publish again when nothing changed', () => {
    connect('live');
    send();
    store.flush();
    let updates = 0;
    store.subscribe(() => (updates += 1));
    store.flush();
    expect(updates).toBe(0);
    time += 1_000;
    store.flush();
    expect(updates).toBe(1);
  });
});

describe('bounded memory', () => {
  beforeEach(() => connect('live'));

  it('discards the oldest queued messages during a burst', () => {
    for (let i = 0; i < LIMITS.queueCapacity + 25; i += 1) send();
    store.flush();
    expect(store.getState().diagnostics.discarded).toBe(25);
    expect(total()).toBe(LIMITS.queueCapacity);
  });

  it('limits queued characters', () => {
    const large = 'x'.repeat(LIMITS.maxMessageChars);
    for (let i = 0; i < 100; i += 1) store.ingest(large);
    expect(store.getState().diagnostics.discarded).toBe(0);
    store.flush();
    expect(store.getState().diagnostics.discarded).toBeGreaterThan(30);
  });

  it('caps the event list while totals stay complete', () => {
    store.setSettings({ bufferSize: 200 });
    for (let i = 0; i < 450; i += 1) send();
    store.flush();
    expect(store.getState().view?.events).toHaveLength(200);
    expect(total()).toBe(450);
    store.setSettings({ bufferSize: 1_000 });
    expect(store.getState().view?.events).toHaveLength(200);
  });

  it('groups sources beyond the limit as other', () => {
    for (let i = 0; i < LIMITS.maxSources + 5; i += 1) send({ source: `source-${i}` });
    store.flush();
    expect(store.getState().view?.sources.size).toBe(LIMITS.maxSources);
    expect(store.getState().view?.hasOtherSources).toBe(true);
  });
});

describe('bad input', () => {
  beforeEach(() => connect('live'));

  it('counts rejected, duplicate and expired records without showing them', () => {
    store.ingest('not json');
    store.ingest(new ArrayBuffer(4));
    store.ingest('x'.repeat(LIMITS.maxMessageChars + 1));
    store.ingest('{"type":"heartbeat"}');
    send({ id: 'same' });
    send({ id: 'same' });
    send({ timestamp: time - 3_600_000 });
    store.flush();
    expect(store.getState().diagnostics).toMatchObject({
      received: 7,
      accepted: 1,
      rejected: 3,
      duplicates: 1,
      expired: 1,
    });
  });
});

describe('pause and resume', () => {
  beforeEach(() => {
    connect('live');
    send();
    store.flush();
  });

  it('freezes the view while data keeps arriving, then catches up', () => {
    store.pause();
    const frozen = store.getState().view;
    time += 2_000;
    send();
    send();
    store.flush();
    expect(store.getState().view).toBe(frozen);
    expect(total()).toBe(1);
    expect(store.getState().newWhilePaused).toBe(2);
    store.resume();
    expect(total()).toBe(3);
    expect(store.getState().newWhilePaused).toBe(0);
  });

  it('applies filters to the frozen data', () => {
    store.pause();
    time += 600_000;
    store.flush();
    store.setFilters({ windowSeconds: 60 });
    expect(total()).toBe(1);
    store.setFilters({ severity: 'critical' });
    expect(total()).toBe(0);
  });

  it('cannot pause before there is data', () => {
    const empty = createStreamStore();
    empty.pause();
    expect(empty.getState().paused).toBe(false);
  });
});

describe('honest numbers when the feed drops', () => {
  it('holds the last known data and clock', () => {
    connect('live');
    send();
    connect('reconnecting', 1);
    const asOf = store.getState().view?.asOf;
    expect(total()).toBe(1);
    time += 3_600_000;
    store.flush();
    store.setSettings({ bufferSize: 200 });
    expect(store.getState().view?.asOf).toBe(asOf);
    expect(total()).toBe(1);
    expect(store.getState().diagnostics.reconnects).toBe(1);
    connect('live');
    expect(total()).toBe(0);
  });
});

describe('long sessions', () => {
  it('stays bounded over an hour of continuous data', () => {
    connect('live');
    for (let second = 0; second < 3_600; second += 1) {
      time += 1_000;
      for (let i = 0; i < 5; i += 1) send({ source: `source-${(second + i) % 40}` });
      store.flush();
    }
    const { view, diagnostics } = store.getState();
    expect(view?.buckets.size).toBeLessThanOrEqual(LIMITS.retentionSeconds);
    expect(view?.events).toHaveLength(1_000);
    expect(view?.sources.size).toBe(LIMITS.maxSources);
    expect(diagnostics.accepted).toBe(18_000);
    expect(diagnostics.queueDepth).toBe(0);
  }, 30_000);
});
