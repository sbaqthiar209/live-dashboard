import { describe, expect, it } from 'vitest';
import { backoffDelay } from '../../src/utils/backoff.ts';
import { DEFAULT_FILTERS, filtersFromSearch, filtersToSearch } from '../../src/utils/filters.ts';
import { formatAge, formatCount, formatRate } from '../../src/utils/helpers.ts';
import { RingBuffer } from '../../src/utils/ringBuffer.ts';

describe('RingBuffer', () => {
  it('never exceeds capacity and returns what it displaced', () => {
    const buffer = new RingBuffer<number>(3);
    expect([1, 2, 3, 4, 5].map((n) => buffer.push(n))).toEqual([
      undefined,
      undefined,
      undefined,
      1,
      2,
    ]);
    expect(buffer.size).toBe(3);
    expect(buffer.toArrayNewestFirst()).toEqual([5, 4, 3]);
    expect(buffer.shift()).toBe(3);
    expect(buffer.size).toBe(2);
  });

  it('keeps the newest items when resized', () => {
    const buffer = new RingBuffer<number>(4);
    [1, 2, 3, 4].forEach((n) => buffer.push(n));
    expect(buffer.resize(2)).toEqual([1, 2]);
    expect(buffer.toArrayNewestFirst()).toEqual([4, 3]);
    buffer.resize(3);
    buffer.push(5);
    expect(buffer.toArrayNewestFirst()).toEqual([5, 4, 3]);
  });

  it('handles an empty buffer and rejects a bad capacity', () => {
    expect(new RingBuffer<number>(1).shift()).toBeUndefined();
    expect(() => new RingBuffer(0)).toThrow(RangeError);
  });
});

describe('backoffDelay', () => {
  const at = (attempt: number, random: number) => backoffDelay(attempt, 500, 30_000, () => random);

  it('doubles the ceiling up to the cap', () => {
    expect([1, 2, 3, 4].map((n) => at(n, 1))).toEqual([500, 1_000, 2_000, 4_000]);
    expect(at(20, 1)).toBe(30_000);
  });

  it('jitters down to a floor, never to zero', () => {
    expect(at(1, 0)).toBe(250);
    expect(at(8, 0)).toBe(250);
    expect(at(8, 0.5)).toBe(15_125);
  });
});

describe('filters in the address bar', () => {
  it('round trips a selection', () => {
    const filters = {
      severity: 'critical',
      category: 'fraud',
      source: 'identity-risk',
      windowSeconds: 900,
    } as const;
    expect(filtersFromSearch(filtersToSearch(filters))).toEqual(filters);
  });

  it('opens on critical events and writes nothing for the defaults', () => {
    expect(filtersFromSearch('').severity).toBe('critical');
    expect(filtersToSearch(DEFAULT_FILTERS)).toBe('');
  });

  it('remembers that every severity was chosen', () => {
    const all = { ...DEFAULT_FILTERS, severity: 'all' } as const;
    expect(filtersToSearch(all)).toBe('?severity=all');
    expect(filtersFromSearch('?severity=all')).toEqual(all);
  });

  it('ignores unknown or hostile values', () => {
    expect(
      filtersFromSearch('?severity=boom&category=<x>&source=%3Cscript%3E&window=999999'),
    ).toEqual(DEFAULT_FILTERS);
  });
});

describe('formatting', () => {
  it('formats counts, rates and ages', () => {
    expect(formatCount(12_345)).toBe('12,345');
    expect(formatRate(4.25)).toBe('4.3');
    expect(formatRate(1_234.5)).toBe('1,235');
    expect([formatAge(-5), formatAge(75_000), formatAge(7_200_000)]).toEqual([
      '0s ago',
      '1m ago',
      '2h ago',
    ]);
  });
});
