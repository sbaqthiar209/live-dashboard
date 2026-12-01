import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSimulator, mulberry32 } from '../../src/services/simulator.ts';
import { checkStreamUrl, createWebSocketTransport } from '../../src/services/webSocketTransport.ts';
import { parseMessage } from '../../src/utils/validate.ts';

const handlers = () => ({ onOpen: vi.fn(), onMessage: vi.fn(), onClose: vi.fn() });

describe('checkStreamUrl', () => {
  it.each(['wss://feed.example.org/stream', 'ws://localhost:8080', 'ws://127.0.0.1:1'])(
    'allows %s',
    (url) => expect(() => checkStreamUrl(url)).not.toThrow(),
  );

  it.each([
    'ws://feed.example.org',
    'http://localhost',
    'wss://user:pass@feed.example.org',
    'wss://feed.example.org/?access_token=abc',
    'wss://feed.example.org/?apiKey=abc',
    'nonsense',
  ])('refuses %s', (url) => expect(() => checkStreamUrl(url)).toThrow());
});

describe('WebSocket transport', () => {
  class FakeSocket {
    static last: FakeSocket;
    onopen: (() => void) | null = null;
    onmessage: ((e: { data: unknown }) => void) | null = null;
    onclose: (() => void) | null = null;
    send = vi.fn();
    close = vi.fn();
    constructor(readonly url: URL) {
      FakeSocket.last = this;
    }
  }
  const options = {
    url: 'wss://feed.example.org',
    WebSocketImpl: FakeSocket as unknown as typeof WebSocket,
  };

  it('sends the token as the first message and never in the address', () => {
    const h = handlers();
    createWebSocketTransport({ ...options, getToken: () => 'test-token' })(h);
    FakeSocket.last.onopen?.();
    expect(FakeSocket.last.send).toHaveBeenCalledWith('{"type":"auth","token":"test-token"}');
    expect(FakeSocket.last.url.href).not.toContain('test-token');
    expect(h.onOpen).toHaveBeenCalled();
  });

  it('forwards messages and detaches on close', () => {
    const h = handlers();
    const transport = createWebSocketTransport(options)(h);
    const socket = FakeSocket.last;
    socket.onopen?.();
    socket.onmessage?.({ data: 'x' });
    socket.onclose?.();
    expect(socket.send).not.toHaveBeenCalled();
    expect(h.onMessage).toHaveBeenCalledWith('x');
    expect(h.onClose).toHaveBeenCalled();
    transport.close();
    expect(socket.onmessage).toBeNull();
    expect(socket.close).toHaveBeenCalledWith(1000);
  });

  it('throws for a disallowed address', () => {
    expect(() =>
      createWebSocketTransport({ ...options, url: 'ws://example.org' })(handlers()),
    ).toThrow();
  });
});

describe('simulator', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('is reproducible from a seed', () => {
    const a = mulberry32(7);
    const b = mulberry32(7);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });

  it('produces valid events at the configured rate', () => {
    const simulator = createSimulator(1);
    simulator.update({ rate: 100, malformed: false });
    const h = handlers();
    const transport = simulator.transport(h);
    vi.advanceTimersByTime(600 + 2_000);
    expect(h.onOpen).toHaveBeenCalledTimes(1);
    const results = h.onMessage.mock.calls.map(([data]) => parseMessage(data));
    expect(results.every((r) => r.ok)).toBe(true);
    const events = results.filter((r) => r.ok && r.message.type === 'event');
    expect(events.length).toBeGreaterThanOrEqual(195);
    expect(events.length).toBeLessThanOrEqual(200);
    transport.close();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('can burst, send invalid records, go silent and drop', () => {
    const simulator = createSimulator(2);
    const h = handlers();
    simulator.transport(h);
    vi.advanceTimersByTime(600);
    simulator.burst();
    expect(h.onMessage).toHaveBeenCalledTimes(5_000);
    expect(h.onMessage.mock.calls.some(([data]) => !parseMessage(data).ok)).toBe(true);
    simulator.update({ silent: true });
    h.onMessage.mockClear();
    simulator.burst();
    vi.advanceTimersByTime(5_000);
    expect(h.onMessage).not.toHaveBeenCalled();
    simulator.drop();
    expect(h.onClose).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    expect(simulator.getSettings().silent).toBe(true);
  });

  it('refuses connections during an outage', () => {
    const simulator = createSimulator(3);
    const first = handlers();
    simulator.transport(first);
    vi.advanceTimersByTime(600);
    simulator.update({ outage: true });
    expect(first.onClose).toHaveBeenCalled();
    const second = handlers();
    simulator.transport(second);
    vi.advanceTimersByTime(600);
    expect(second.onOpen).not.toHaveBeenCalled();
    expect(second.onClose).toHaveBeenCalled();
  });
});
