import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StreamClient } from '../../src/services/streamClient.ts';
import type { TransportHandlers } from '../../src/services/transport.ts';
import type { ConnectionStatus } from '../../src/types/event.ts';

function setup(timing = {}) {
  const connections: { handlers: TransportHandlers; close: ReturnType<typeof vi.fn> }[] = [];
  const statuses: ConnectionStatus[] = [];
  const messages: unknown[] = [];
  const client = new StreamClient({
    createTransport: (handlers) => {
      const close = vi.fn();
      connections.push({ handlers, close });
      return { close };
    },
    onStatus: (status) => statuses.push(status),
    onMessage: (data) => messages.push(data),
    random: () => 1,
    timing,
  });
  const last = <T>(list: T[]): T => {
    const item = list.at(-1);
    if (!item) throw new Error('Nothing recorded yet');
    return item;
  };
  const latest = () => last(connections);
  const status = () => last(statuses);
  return { client, connections, statuses, messages, latest, status };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('StreamClient', () => {
  it('moves from connecting to live and forwards messages', () => {
    const t = setup();
    t.client.start();
    t.client.start();
    expect(t.status().state).toBe('connecting');
    t.latest().handlers.onOpen();
    t.latest().handlers.onMessage('hello');
    expect(t.status().state).toBe('live');
    expect(t.messages).toEqual(['hello']);
    expect(t.connections).toHaveLength(1);
  });

  it('reconnects with growing delays and ends in error', () => {
    const t = setup({ maxAttempts: 3 });
    t.client.start();
    for (const delay of [500, 1_000, 2_000]) {
      t.latest().handlers.onClose();
      expect(t.status()).toMatchObject({ state: 'reconnecting', retryAt: Date.now() + delay });
      const before = t.connections.length;
      vi.advanceTimersByTime(delay - 1);
      expect(t.connections).toHaveLength(before);
      vi.advanceTimersByTime(1);
      expect(t.connections).toHaveLength(before + 1);
    }
    t.latest().handlers.onClose();
    expect(t.status()).toMatchObject({ state: 'error', errorCode: 'CONNECT_FAILED' });
    vi.advanceTimersByTime(120_000);
    expect(t.connections).toHaveLength(4);
  });

  it('recovers when the operator retries', () => {
    const t = setup({ maxAttempts: 0 });
    t.client.start();
    t.latest().handlers.onClose();
    expect(t.status().state).toBe('error');
    t.client.reconnectNow();
    expect(t.status()).toMatchObject({ state: 'connecting', attempt: 0 });
    t.latest().handlers.onOpen();
    expect(t.status().state).toBe('live');
  });

  it('can skip the wait when the network returns', () => {
    const t = setup();
    t.client.start();
    t.latest().handlers.onClose();
    t.client.reconnectNow();
    expect(t.connections).toHaveLength(2);
    vi.advanceTimersByTime(600);
    expect(t.connections).toHaveLength(2);
  });

  it('times out a connection that never opens', () => {
    const t = setup();
    t.client.start();
    vi.advanceTimersByTime(8_000);
    expect(t.status()).toMatchObject({ state: 'reconnecting', errorCode: 'CONNECT_TIMEOUT' });
    expect(t.latest().close).toHaveBeenCalled();
  });

  it('treats a silent connection as dropped', () => {
    const t = setup();
    t.client.start();
    t.latest().handlers.onOpen();
    for (let i = 0; i < 10; i += 1) {
      vi.advanceTimersByTime(1_000);
      t.latest().handlers.onMessage('beat');
    }
    expect(t.status().state).toBe('live');
    vi.advanceTimersByTime(5_000);
    expect(t.status()).toMatchObject({ state: 'reconnecting', errorCode: 'FEED_SILENT' });
  });

  it('does not blame the feed when the browser delayed the timers', () => {
    const t = setup();
    t.client.start();
    t.latest().handlers.onOpen();
    vi.setSystemTime(Date.now() + 60_000);
    vi.advanceTimersByTime(1_000);
    expect(t.status().state).toBe('live');
  });

  it('keeps counting attempts while a connection flaps, and resets once stable', () => {
    const t = setup();
    t.client.start();
    for (let i = 1; i <= 3; i += 1) {
      t.latest().handlers.onOpen();
      t.latest().handlers.onClose();
      expect(t.status()).toMatchObject({ attempt: i, errorCode: 'DROPPED' });
      vi.advanceTimersByTime(500 * 2 ** (i - 1));
    }
    t.latest().handlers.onOpen();
    for (let i = 0; i < 11; i += 1) {
      vi.advanceTimersByTime(1_000);
      t.latest().handlers.onMessage('beat');
    }
    expect(t.status()).toMatchObject({ state: 'live', attempt: 0 });
  });

  it('ignores callbacks from a replaced connection', () => {
    const t = setup();
    t.client.start();
    const old = t.latest().handlers;
    old.onClose();
    vi.advanceTimersByTime(500);
    t.latest().handlers.onOpen();
    old.onMessage('stale');
    old.onClose();
    old.onOpen();
    expect(t.messages).toEqual([]);
    expect(t.status().state).toBe('live');
  });

  it('releases every timer and connection on stop', () => {
    const t = setup();
    t.client.start();
    t.latest().handlers.onOpen();
    t.client.stop();
    expect(t.latest().close).toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
    t.client.retry();
    t.client.reconnectNow();
    expect(t.connections).toHaveLength(1);
  });

  it('treats a transport that throws as a failed attempt', () => {
    const statuses: ConnectionStatus[] = [];
    const client = new StreamClient({
      createTransport: () => {
        throw new Error('bad address');
      },
      onStatus: (s) => statuses.push(s),
      onMessage: () => undefined,
      timing: { maxAttempts: 1 },
    });
    client.start();
    vi.advanceTimersByTime(1_000);
    expect(statuses.at(-1)?.state).toBe('error');
    client.stop();
  });
});
