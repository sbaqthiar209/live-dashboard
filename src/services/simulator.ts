import { DEFAULTS } from '../config.ts';
import type { Category, Severity } from '../types/event.ts';
import type { Simulator, SimulatorSettings } from '../types/simulator.ts';
import type { TransportFactory } from './transport.ts';

const TICK_MS = 50;
const HEARTBEAT_MS = 2_000;
const CONNECT_DELAY_MS = 600;
const BURST_SIZE = 5_000;

const SOURCES: Record<Category, readonly string[]> = {
  security: ['perimeter-gateway', 'access-control'],
  fraud: ['payment-screening', 'identity-risk'],
  infrastructure: ['pipeline-north', 'power-grid'],
  sensor: ['iot-field-hub', 'traffic-sensors'],
  service: ['api-gateway', 'data-platform'],
};

const MESSAGES: Record<Category, Record<Severity, readonly string[]>> = {
  security: {
    critical: ['Forced entry detected at a restricted door'],
    error: ['Repeated sign-in failures from one address'],
    warning: ['Badge used outside permitted hours'],
    info: ['Access granted at checkpoint'],
  },
  fraud: {
    critical: ['Transaction blocked: matches a confirmed fraud pattern'],
    error: ['Identity verification failed'],
    warning: ['Unusual payment velocity on one account'],
    info: ['Screening completed with no match'],
  },
  infrastructure: {
    critical: ['Pipeline pressure outside the safe range'],
    error: ['Substation stopped reporting'],
    warning: ['Valve response slower than expected'],
    info: ['Scheduled telemetry received'],
  },
  sensor: {
    critical: ['Smoke threshold exceeded'],
    error: ['Sensor reading out of calibration'],
    warning: ['Sensor battery low'],
    info: ['Reading within the normal range'],
  },
  service: {
    critical: ['Service unavailable to all callers'],
    error: ['Request failed after retries'],
    warning: ['Response time above target'],
    info: ['Health check passed'],
  },
};

const CATEGORY_LIST = Object.keys(SOURCES) as Category[];

/** Small seeded generator, so a seed reproduces the same data and the same fault. */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

export interface SimulatorHandle extends Simulator {
  readonly transport: TransportFactory;
}

export function createSimulator(seed = Date.now()): SimulatorHandle {
  const random = mulberry32(seed);
  let settings: SimulatorSettings = {
    rate: DEFAULTS.simulatorRate,
    outage: false,
    silent: false,
    malformed: true,
  };
  let connection: { burst: () => void; drop: () => void } | null = null;
  let sequence = 0;
  let load = 0;

  const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)] as T;

  function nextEvent(): string {
    // A slow wave with occasional spikes gives the chart something to show.
    load = load * 0.995 + (random() < 0.0008 ? 4 : 0);
    const wave = 1 + 0.35 * Math.sin(Date.now() / 23_000);
    const value = Math.round((70 + random() * 90) * wave * (1 + load * 0.5));
    const roll = random() + Math.min(load * 0.02, 0.1);
    const severity: Severity =
      roll > 0.97 ? 'critical' : roll > 0.91 ? 'error' : roll > 0.78 ? 'warning' : 'info';
    const category = pick(CATEGORY_LIST);
    sequence += 1;
    return JSON.stringify({
      type: 'event',
      id: `evt-${seed.toString(36)}-${sequence.toString(36)}`,
      timestamp: Date.now(),
      category,
      severity,
      status: severity === 'info' ? 'resolved' : pick(['open', 'open', 'acknowledged'] as const),
      source: pick(SOURCES[category]),
      entityId: `${category.slice(0, 3)}-${100 + Math.floor(random() * 900)}`,
      value,
      message: pick(MESSAGES[category][severity]),
    });
  }

  const malformedMessage = (): string =>
    pick([
      '{"type":"event","id":',
      '{"type":"event","severity":"catastrophic"}',
      '<img src=x onerror=alert(1)>',
      '{"type":"unknown"}',
    ]);

  const transport: TransportFactory = (handlers) => {
    let ticker: ReturnType<typeof setInterval> | undefined;
    let heartbeat: ReturnType<typeof setInterval> | undefined;
    let owed = 0;
    let last = Date.now();

    const stop = () => {
      clearTimeout(opening);
      clearInterval(ticker);
      clearInterval(heartbeat);
      if (connection === self) connection = null;
    };
    const emit = (count: number) => {
      for (let i = 0; i < count; i += 1) {
        const bad = settings.malformed && random() < 0.004;
        handlers.onMessage(bad ? malformedMessage() : nextEvent());
      }
    };
    const self = {
      burst: () => {
        if (!settings.silent) emit(BURST_SIZE);
      },
      drop: () => {
        stop();
        handlers.onClose();
      },
    };

    const opening = setTimeout(() => {
      if (settings.outage) {
        self.drop();
        return;
      }
      connection = self;
      last = Date.now();
      handlers.onOpen();
      ticker = setInterval(() => {
        const now = Date.now();
        // After a throttled period, send at most one second of backlog.
        owed += settings.rate * Math.min((now - last) / 1000, 1);
        last = now;
        const count = Math.floor(owed);
        owed -= count;
        if (!settings.silent) emit(count);
      }, TICK_MS);
      heartbeat = setInterval(() => {
        if (!settings.silent) handlers.onMessage('{"type":"heartbeat"}');
      }, HEARTBEAT_MS);
    }, CONNECT_DELAY_MS);

    return { close: stop };
  };

  return {
    transport,
    getSettings: () => settings,
    update: (changes) => {
      settings = { ...settings, ...changes };
      if (changes.outage) connection?.drop();
    },
    burst: () => connection?.burst(),
    drop: () => connection?.drop(),
  };
}
