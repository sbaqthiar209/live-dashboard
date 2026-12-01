import { LIMITS } from '../config.ts';
import {
  SEVERITIES,
  type Category,
  type Filters,
  type Severity,
  type TelemetryEvent,
} from '../types/event.ts';

export const OTHER_SOURCE = 'other';

/** Totals for one severity, category and source within one second. */
export interface Cell {
  readonly severity: Severity;
  readonly category: Category;
  readonly source: string;
  count: number;
  sum: number;
  max: number;
}

/** Epoch second to the cells recorded in it. */
export type Buckets = Map<number, Map<string, Cell>>;

export function addToBuckets(buckets: Buckets, event: TelemetryEvent, sourceKey: string): void {
  const second = Math.floor(event.timestamp / 1000);
  let cells = buckets.get(second);
  if (!cells) {
    cells = new Map();
    buckets.set(second, cells);
  }
  const key = `${event.severity}|${event.category}|${sourceKey}`;
  const cell = cells.get(key);
  if (cell) {
    cell.count += 1;
    cell.sum += event.value;
    cell.max = Math.max(cell.max, event.value);
  } else {
    cells.set(key, {
      severity: event.severity,
      category: event.category,
      source: sourceKey,
      count: 1,
      sum: event.value,
      max: event.value,
    });
  }
}

export function pruneBuckets(buckets: Buckets, nowMs: number): void {
  const oldest = Math.floor(nowMs / 1000) - LIMITS.retentionSeconds;
  for (const second of buckets.keys()) {
    if (second <= oldest) buckets.delete(second);
  }
}

export function cloneBuckets(buckets: Buckets): Buckets {
  return new Map(
    [...buckets].map(([second, cells]) => [
      second,
      new Map([...cells].map(([key, cell]) => [key, { ...cell }])),
    ]),
  );
}

/** First second (inclusive) of a window that ends at `nowMs`. */
export function windowStart(nowMs: number, windowSeconds: number): number {
  return Math.floor(nowMs / 1000) - windowSeconds + 1;
}

/** The one filter rule shared by KPI cards, chart and feed. */
export function matchesDimensions(
  item: { category: Category; source: string },
  filters: Filters,
): boolean {
  return (
    (filters.category === 'all' || item.category === filters.category) &&
    (filters.source === 'all' || item.source === filters.source)
  );
}

export function filterEvents(
  events: readonly TelemetryEvent[],
  filters: Filters,
  nowMs: number,
  knownSources: ReadonlySet<string>,
): TelemetryEvent[] {
  const start = windowStart(nowMs, filters.windowSeconds) * 1000;
  const end = (Math.floor(nowMs / 1000) + 1) * 1000;
  return events.filter(
    (event) =>
      event.timestamp >= start &&
      event.timestamp < end &&
      (filters.severity === 'all' || event.severity === filters.severity) &&
      matchesDimensions(
        {
          category: event.category,
          source: knownSources.has(event.source) ? event.source : OTHER_SOURCE,
        },
        filters,
      ),
  );
}

export interface Series {
  /** Epoch seconds at the start of each step. */
  readonly time: number[];
  /** `null` marks a step with no matching data, drawn as a gap and never as zero. */
  readonly average: (number | null)[];
  readonly maximum: (number | null)[];
  readonly stepSeconds: number;
}

export interface Summary {
  /** Events in the window that match every filter. */
  readonly total: number;
  /** Counts per severity, ignoring the severity filter so levels stay comparable. */
  readonly bySeverity: Readonly<Record<Severity, number>>;
  /** Matching events per second over the last complete seconds. */
  readonly rate: number;
  readonly series: Series;
}

const RATE_SECONDS = 10;

export function chartStep(windowSeconds: number): number {
  if (windowSeconds <= 60) return 1;
  return windowSeconds <= 300 ? 2 : 5;
}

export function summarize(
  buckets: Buckets,
  filters: Filters,
  nowMs: number,
  firstDataMs: number,
): Summary {
  const nowSecond = Math.floor(nowMs / 1000);
  const start = windowStart(nowMs, filters.windowSeconds);
  const step = chartStep(filters.windowSeconds);
  const alignedStart = Math.floor(start / step) * step;
  const length = Math.floor((nowSecond - alignedStart) / step) + 1;

  const sums = new Array<number>(length).fill(0);
  const counts = new Array<number>(length).fill(0);
  const maxima = new Array<number>(length).fill(0);
  const bySeverity = Object.fromEntries(SEVERITIES.map((s) => [s, 0])) as Record<Severity, number>;

  // The current second is still filling, so the rate uses the ones before it.
  const rateSeconds = Math.max(
    1,
    Math.min(RATE_SECONDS, nowSecond - Math.floor(firstDataMs / 1000)),
  );
  const rateStart = nowSecond - rateSeconds;
  let total = 0;
  let recent = 0;

  for (const [second, cells] of buckets) {
    if (second < start || second > nowSecond) continue;
    const index = Math.floor((second - alignedStart) / step);
    for (const cell of cells.values()) {
      if (!matchesDimensions(cell, filters)) continue;
      bySeverity[cell.severity] += cell.count;
      if (filters.severity !== 'all' && cell.severity !== filters.severity) continue;
      total += cell.count;
      if (second >= rateStart && second < nowSecond) recent += cell.count;
      sums[index] = (sums[index] ?? 0) + cell.sum;
      counts[index] = (counts[index] ?? 0) + cell.count;
      maxima[index] = Math.max(maxima[index] ?? 0, cell.max);
    }
  }

  return {
    total,
    bySeverity,
    rate: recent / rateSeconds,
    series: {
      stepSeconds: step,
      time: counts.map((_, i) => alignedStart + i * step),
      average: counts.map((count, i) => (count ? (sums[i] ?? 0) / count : null)),
      maximum: counts.map((count, i) => (count ? (maxima[i] ?? 0) : null)),
    },
  };
}
