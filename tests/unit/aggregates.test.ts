import { describe, expect, it } from 'vitest';
import type { Filters, TelemetryEvent } from '../../src/types/event.ts';
import {
  addToBuckets,
  cloneBuckets,
  filterEvents,
  pruneBuckets,
  summarize,
  type Buckets,
} from '../../src/utils/aggregates.ts';
import { DEFAULT_FILTERS } from '../../src/utils/filters.ts';
import { event, NOW } from './factory.ts';

const ALL_LEVELS: Filters = { ...DEFAULT_FILTERS, severity: 'all' };
const FIVE_MINUTES: Filters = { ...ALL_LEVELS, windowSeconds: 300 };
const sources = new Set(['perimeter-gateway', 'api-gateway']);
const events: TelemetryEvent[] = [
  event({ severity: 'critical', timestamp: NOW - 2_000, value: 300 }),
  event({ severity: 'info', timestamp: NOW - 2_000, value: 100 }),
  event({ severity: 'info', category: 'service', source: 'api-gateway', timestamp: NOW - 5_000 }),
  event({ severity: 'error', source: 'rare-source', timestamp: NOW - 90_000 }),
  event({ severity: 'warning', timestamp: NOW - 400_000 }),
];

function build(): Buckets {
  const buckets: Buckets = new Map();
  for (const item of events) {
    addToBuckets(buckets, item, sources.has(item.source) ? item.source : 'other');
  }
  return buckets;
}

const filterSets: Filters[] = [
  FIVE_MINUTES,
  ALL_LEVELS,
  { ...FIVE_MINUTES, windowSeconds: 900 },
  { ...FIVE_MINUTES, severity: 'info' },
  { ...FIVE_MINUTES, category: 'service' },
  { ...FIVE_MINUTES, source: 'other' },
  { ...FIVE_MINUTES, source: 'api-gateway', severity: 'critical' },
];

describe('consistency between KPI cards and the feed', () => {
  it.each(filterSets)('agrees for %j', (filters) => {
    const summary = summarize(build(), filters, NOW, NOW - 400_000);
    expect(filterEvents(events, filters, NOW, sources)).toHaveLength(summary.total);
  });
});

describe('summarize', () => {
  it('keeps severity counts comparable while one level is selected', () => {
    const summary = summarize(build(), { ...FIVE_MINUTES, severity: 'info' }, NOW, NOW - 9e5);
    expect(summary.total).toBe(2);
    expect(summary.bySeverity).toEqual({ critical: 1, error: 1, warning: 0, info: 2 });
  });

  it('marks steps without data as gaps, not zero', () => {
    const { series } = summarize(build(), { ...FIVE_MINUTES, windowSeconds: 60 }, NOW, 0);
    expect(series.time).toHaveLength(60);
    expect(series.average.filter((v) => v !== null)).toEqual([100, 200]);
    expect(series.maximum.filter((v) => v !== null)).toEqual([100, 300]);
    expect(series.average).not.toContain(0);
  });

  it('computes the rate from complete seconds since data began', () => {
    expect(summarize(build(), FIVE_MINUTES, NOW, NOW - 100_000).rate).toBeCloseTo(0.3);
    expect(summarize(build(), FIVE_MINUTES, NOW, NOW - 5_000).rate).toBeCloseTo(0.6);
    expect(summarize(new Map(), FIVE_MINUTES, NOW, NOW).rate).toBe(0);
  });

  it.each([
    [60, 1],
    [300, 2],
    [900, 5],
  ])('uses a bounded number of points for %i seconds', (windowSeconds, step) => {
    const { series } = summarize(build(), { ...FIVE_MINUTES, windowSeconds }, NOW, 0);
    expect(series.stepSeconds).toBe(step);
    expect(series.time.length).toBeLessThanOrEqual(windowSeconds / step + 1);
  });
});

describe('bucket retention', () => {
  it('prunes old seconds and clones without sharing cells', () => {
    const buckets = build();
    const copy = cloneBuckets(buckets);
    pruneBuckets(buckets, NOW + 600_000);
    expect(buckets.size).toBeLessThan(copy.size);
    addToBuckets(buckets, event({ severity: 'info', timestamp: NOW - 2_000 }), 'perimeter-gateway');
    expect(summarize(copy, FIVE_MINUTES, NOW, 0).total).toBe(4);
  });
});
