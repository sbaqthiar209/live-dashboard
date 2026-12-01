import { DEFAULTS, TIME_WINDOWS_SECONDS } from '../config.ts';
import { CATEGORIES, SEVERITIES, type Filters } from '../types/event.ts';

/** The console opens on the most urgent level. */
export const DEFAULT_FILTERS: Filters = {
  severity: 'critical',
  category: 'all',
  source: 'all',
  windowSeconds: DEFAULTS.timeWindowSeconds,
};

function oneOf<T extends string>(allowed: readonly T[], value: string | null): T | 'all' {
  return allowed.find((item) => item === value) ?? 'all';
}

/** Removes every narrowing filter and keeps the time window. */
export const CLEARED_FILTERS = { severity: 'all', category: 'all', source: 'all' } as const;

/** The address bar is untrusted input too: anything unknown falls back to the default. */
export function filtersFromSearch(search: string): Filters {
  const params = new URLSearchParams(search);
  const source = params.get('source');
  const windowSeconds = Number(params.get('window'));
  return {
    severity:
      params.get('severity') === 'all'
        ? 'all'
        : (SEVERITIES.find((level) => level === params.get('severity')) ??
          DEFAULT_FILTERS.severity),
    category: oneOf(CATEGORIES, params.get('category')),
    source: source && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/.test(source) ? source : 'all',
    windowSeconds:
      TIME_WINDOWS_SECONDS.find((value) => value === windowSeconds) ??
      DEFAULT_FILTERS.windowSeconds,
  };
}

export function filtersToSearch(filters: Filters): string {
  const params = new URLSearchParams();
  if (filters.severity !== DEFAULT_FILTERS.severity) params.set('severity', filters.severity);
  if (filters.category !== 'all') params.set('category', filters.category);
  if (filters.source !== 'all') params.set('source', filters.source);
  if (filters.windowSeconds !== DEFAULT_FILTERS.windowSeconds) {
    params.set('window', String(filters.windowSeconds));
  }
  const query = params.toString();
  return query ? `?${query}` : '';
}

export const hasActiveFilters = (filters: Filters): boolean =>
  filters.severity !== 'all' || filters.category !== 'all' || filters.source !== 'all';
