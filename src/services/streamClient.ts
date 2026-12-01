import { CONNECTION } from '../config.ts';
import type { ConnectionErrorCode, ConnectionState, ConnectionStatus } from '../types/event.ts';
import { backoffDelay } from '../utils/backoff.ts';
import { logEvent } from '../utils/logger.ts';
import type { Transport, TransportFactory } from './transport.ts';

export interface StreamClientOptions {
  createTransport: TransportFactory;
  onStatus: (status: ConnectionStatus) => void;
  onMessage: (data: unknown) => void;
  timing?: Partial<Record<keyof typeof CONNECTION, number>>;
  random?: () => number;
}

const WATCHDOG_MS = 1_000;

/**
 * Owns the connection life cycle: connecting, live, reconnecting, error.
 * A silent connection is treated as a dropped one, so the screen never freezes quietly.
 */
export class StreamClient {
  private readonly options: StreamClientOptions;
  private readonly timing: Record<keyof typeof CONNECTION, number>;
  private transport: Transport | null = null;
  private state: ConnectionState = 'connecting';
  private attempt = 0;
  private running = false;
  /** Callbacks from a replaced transport carry an old number and are ignored. */
  private generation = 0;
  private lastMessageAt = 0;
  private lastCheckAt = 0;
  private connectTimer: ReturnType<typeof setTimeout> | undefined;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private stableTimer: ReturnType<typeof setTimeout> | undefined;
  private watchdog: ReturnType<typeof setInterval> | undefined;

  constructor(options: StreamClientOptions) {
    this.options = options;
    this.timing = { ...CONNECTION, ...options.timing };
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.attempt = 0;
    this.publish('connecting');
    this.open();
  }

  stop(): void {
    this.running = false;
    this.teardown();
    clearTimeout(this.retryTimer);
  }

  /** Operator action: reconnect now with a fresh attempt budget. */
  retry(): void {
    if (!this.running) return;
    this.teardown();
    clearTimeout(this.retryTimer);
    this.attempt = 0;
    this.publish('connecting');
    this.open();
  }

  /** Skip the remaining wait, for example when the network returns. */
  reconnectNow(): void {
    if (!this.running) return;
    if (this.state === 'error') {
      this.retry();
    } else if (this.state === 'reconnecting' && !this.transport) {
      clearTimeout(this.retryTimer);
      this.publish('reconnecting');
      this.open();
    }
  }

  private open(): void {
    this.generation += 1;
    const current = this.generation;
    const isCurrent = () => this.running && current === this.generation;

    this.connectTimer = setTimeout(() => {
      if (isCurrent()) this.fail('CONNECT_TIMEOUT');
    }, this.timing.connectTimeoutMs);

    try {
      this.transport = this.options.createTransport({
        onOpen: () => {
          if (isCurrent()) this.handleOpen();
        },
        onMessage: (data) => {
          if (!isCurrent()) return;
          this.lastMessageAt = Date.now();
          this.options.onMessage(data);
        },
        onClose: () => {
          if (isCurrent()) this.fail(this.state === 'live' ? 'DROPPED' : 'CONNECT_FAILED');
        },
      });
    } catch {
      this.fail('CONNECT_FAILED');
    }
  }

  private handleOpen(): void {
    clearTimeout(this.connectTimer);
    this.lastMessageAt = this.lastCheckAt = Date.now();
    this.publish('live');
    this.stableTimer = setTimeout(() => {
      this.attempt = 0;
      this.publish('live');
    }, this.timing.stableAfterMs);
    this.watchdog = setInterval(() => this.checkSilence(), WATCHDOG_MS);
  }

  private checkSilence(): void {
    const now = Date.now();
    // Browsers slow timers in hidden tabs. A late check says nothing about the feed.
    if (now - this.lastCheckAt > WATCHDOG_MS * 2.5) this.lastMessageAt = now;
    this.lastCheckAt = now;
    if (now - this.lastMessageAt >= this.timing.heartbeatTimeoutMs) this.fail('FEED_SILENT');
  }

  private fail(errorCode: ConnectionErrorCode): void {
    this.teardown();
    clearTimeout(this.retryTimer);

    if (this.attempt >= this.timing.maxAttempts) {
      logEvent('STREAM_FAILED', { attempts: this.attempt });
      this.publish('error', null, errorCode);
      return;
    }

    this.attempt += 1;
    const delay = backoffDelay(
      this.attempt,
      this.timing.backoffBaseMs,
      this.timing.backoffCapMs,
      this.options.random,
    );
    logEvent('STREAM_RECONNECT', { attempt: this.attempt, delayMs: delay });
    this.publish('reconnecting', Date.now() + delay, errorCode);
    this.retryTimer = setTimeout(() => {
      this.publish('reconnecting', null, errorCode);
      this.open();
    }, delay);
  }

  private teardown(): void {
    this.generation += 1;
    clearTimeout(this.connectTimer);
    clearTimeout(this.stableTimer);
    clearInterval(this.watchdog);
    const transport = this.transport;
    this.transport = null;
    transport?.close();
  }

  private publish(
    state: ConnectionState,
    retryAt: number | null = null,
    errorCode: ConnectionErrorCode | null = null,
  ): void {
    this.state = state;
    this.options.onStatus({ state, attempt: this.attempt, retryAt, errorCode });
  }
}
