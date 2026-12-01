/** Ordered from most to least urgent. The order is used everywhere in the UI. */
export const SEVERITIES = ['critical', 'error', 'warning', 'info'] as const;
export const CATEGORIES = ['security', 'fraud', 'infrastructure', 'sensor', 'service'] as const;
export const EVENT_STATUSES = ['open', 'acknowledged', 'resolved'] as const;

export type Severity = (typeof SEVERITIES)[number];
export type Category = (typeof CATEGORIES)[number];
export type EventStatus = (typeof EVENT_STATUSES)[number];

/** A validated record. Only `utils/validate.ts` creates these from wire data. */
export interface TelemetryEvent {
  readonly id: string;
  /** Epoch milliseconds. */
  readonly timestamp: number;
  readonly category: Category;
  readonly severity: Severity;
  readonly status: EventStatus;
  readonly source: string;
  readonly entityId: string;
  /** Response time of the entity, in milliseconds. */
  readonly value: number;
  readonly message: string;
}

export type StreamMessage =
  { readonly type: 'event'; readonly event: TelemetryEvent } | { readonly type: 'heartbeat' };

export type ConnectionState = 'connecting' | 'live' | 'reconnecting' | 'error';
/** `paused` is an operator choice layered over the connection state. */
export type DisplayState = ConnectionState | 'paused';

export type ConnectionErrorCode = 'CONNECT_FAILED' | 'CONNECT_TIMEOUT' | 'FEED_SILENT' | 'DROPPED';

export interface ConnectionStatus {
  readonly state: ConnectionState;
  /** Reconnect attempts made since the last stable connection. */
  readonly attempt: number;
  /** When the next attempt starts, while waiting. */
  readonly retryAt: number | null;
  readonly errorCode: ConnectionErrorCode | null;
}

export interface Filters {
  readonly severity: Severity | 'all';
  readonly category: Category | 'all';
  /** A source name, "other", or "all". */
  readonly source: string;
  readonly windowSeconds: number;
}
