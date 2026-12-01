/** Every limit that protects the console lives here. */
export const LIMITS = {
  /** Largest accepted wire message, in characters. */
  maxMessageChars: 64 * 1024,
  /** Messages waiting for the next flush. Oldest are discarded when full. */
  queueCapacity: 5_000,
  /** Total characters held in the queue, so large messages cannot exhaust memory. */
  queueMaxChars: 4_000_000,
  /** Seconds of per-second aggregates kept (the longest time window). */
  retentionSeconds: 900,
  /** Distinct sources tracked individually. Further sources are grouped as "other". */
  maxSources: 20,
  /** How far ahead of the local clock a record may be stamped. */
  maxFutureSkewMs: 60_000,
} as const;

export const BUFFER_SIZES = [200, 1_000, 5_000] as const;
export const FLUSH_INTERVALS_MS = [100, 250, 500, 1_000] as const;
export const TIME_WINDOWS_SECONDS = [60, 300, 900] as const;

export type BufferSize = (typeof BUFFER_SIZES)[number];
export type FlushInterval = (typeof FLUSH_INTERVALS_MS)[number];
export type TimeWindow = (typeof TIME_WINDOWS_SECONDS)[number];

export const DEFAULTS = {
  bufferSize: 1_000,
  flushIntervalMs: 250,
  timeWindowSeconds: 60,
  simulatorRate: 25,
} as const satisfies {
  bufferSize: BufferSize;
  flushIntervalMs: FlushInterval;
  timeWindowSeconds: TimeWindow;
  simulatorRate: number;
};

export const CONNECTION = {
  connectTimeoutMs: 8_000,
  heartbeatTimeoutMs: 5_000,
  backoffBaseMs: 500,
  backoffCapMs: 30_000,
  maxAttempts: 8,
  /** A connection must survive this long before the attempt counter resets. */
  stableAfterMs: 10_000,
} as const;

/** Undefined means the built-in simulator is used. */
export const STREAM_URL: string | undefined =
  (import.meta.env.VITE_STREAM_URL as string | undefined)?.trim() || undefined;
