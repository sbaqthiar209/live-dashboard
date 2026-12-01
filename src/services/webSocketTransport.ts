import { logEvent } from '../utils/logger.ts';
import type { TransportFactory } from './transport.ts';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/** Requires encryption off the local machine and refuses credentials in the address. */
export function checkStreamUrl(value: string): URL {
  const url = new URL(value);
  const secure =
    url.protocol === 'wss:' || (url.protocol === 'ws:' && LOCAL_HOSTS.has(url.hostname));
  const carriesSecret =
    url.username !== '' ||
    url.password !== '' ||
    [...url.searchParams.keys()].some((key) => /token|key|secret|auth|password/i.test(key));
  if (!secure || carriesSecret) throw new Error('Stream address is not allowed');
  return url;
}

export interface WebSocketOptions {
  url: string;
  /** Read at connect time and held in memory only. Sent as the first message. */
  getToken?: () => string | undefined;
  WebSocketImpl?: typeof WebSocket;
}

export function createWebSocketTransport({
  url,
  getToken,
  WebSocketImpl = WebSocket,
}: WebSocketOptions): TransportFactory {
  return (handlers) => {
    let target: URL;
    try {
      target = checkStreamUrl(url);
    } catch (error) {
      logEvent('STREAM_URL_REJECTED');
      throw error;
    }

    const socket = new WebSocketImpl(target);
    socket.onopen = () => {
      const token = getToken?.();
      if (token) socket.send(JSON.stringify({ type: 'auth', token }));
      handlers.onOpen();
    };
    socket.onmessage = (event: MessageEvent<unknown>) => handlers.onMessage(event.data);
    socket.onclose = () => handlers.onClose();

    return {
      close: () => {
        socket.onopen = socket.onmessage = socket.onclose = null;
        socket.close(1000);
      },
    };
  };
}
