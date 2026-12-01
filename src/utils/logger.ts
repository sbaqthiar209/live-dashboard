/**
 * Logs fixed codes with numeric context only. Payloads, URLs and tokens
 * cannot be passed in, so they cannot leak into the console.
 */
export type LogCode =
  'STREAM_RECONNECT' | 'STREAM_FAILED' | 'STREAM_URL_REJECTED' | 'WIDGET_CRASHED';

export function logEvent(code: LogCode, context: Readonly<Record<string, number>> = {}): void {
  if (import.meta.env.DEV && import.meta.env.MODE !== 'test') {
    console.warn(`[live-dashboard] ${code}`, context);
  }
}
