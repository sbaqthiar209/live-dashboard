import type { TelemetryEvent } from '../../src/types/event.ts';

export const NOW = Date.UTC(2026, 11, 1, 10, 0, 0, 500);

let sequence = 0;

export function wireEvent(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  sequence += 1;
  return {
    type: 'event',
    id: `evt-${sequence}`,
    timestamp: NOW,
    category: 'security',
    severity: 'info',
    status: 'open',
    source: 'perimeter-gateway',
    entityId: 'sec-101',
    value: 100,
    message: 'Access granted',
    ...overrides,
  };
}

export const raw = (overrides: Record<string, unknown> = {}): string =>
  JSON.stringify(wireEvent(overrides));

export function event(overrides: Partial<TelemetryEvent> = {}): TelemetryEvent {
  const fields = wireEvent();
  delete fields.type;
  return { ...(fields as unknown as TelemetryEvent), ...overrides };
}
