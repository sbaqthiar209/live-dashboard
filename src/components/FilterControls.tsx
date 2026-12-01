import { Check, FilterX, Link2, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { TIME_WINDOWS_SECONDS } from '../config.ts';
import { useSourceCatalog, useSourceName } from '../hooks/sourceCatalogContext.ts';
import { useStream, useStreamContext } from '../hooks/streamContext.ts';
import { CATEGORIES, SEVERITIES, type Category, type Severity } from '../types/event.ts';
import { OTHER_SOURCE } from '../utils/aggregates.ts';
import { CLEARED_FILTERS, hasActiveFilters } from '../utils/filters.ts';
import { capitalize } from '../utils/helpers.ts';

function SourceSelect() {
  const { store } = useStreamContext();
  const selected = useStream((s) => s.filters.source);
  const sourceName = useSourceName();
  const { catalog, reload } = useSourceCatalog();
  // A string key keeps this select from re-rendering on every data update.
  const list = useStream((s) =>
    s.view
      ? [...s.view.sources]
          .sort()
          .concat(s.view.hasOtherSources ? [OTHER_SOURCE] : [])
          .join(',')
      : '',
  );
  const sources = list ? list.split(',') : [];
  if (selected !== 'all' && !sources.includes(selected)) sources.push(selected);

  return (
    <div className="source-field">
      <label className="field">
        <span>Source</span>
        <select value={selected} onChange={(e) => store.setFilters({ source: e.target.value })}>
          <option value="all">All sources</option>
          {sources.map((source) => (
            <option key={source} value={source}>
              {sourceName(source)}
            </option>
          ))}
        </select>
      </label>
      {catalog.status === 'error' && (
        <button type="button" className="link-button" onClick={reload}>
          <RotateCcw size={14} aria-hidden="true" />
          Names unavailable. Retry
        </button>
      )}
    </div>
  );
}

function CopyLinkButton() {
  const [result, setResult] = useState<'idle' | 'copied' | 'failed'>('idle');

  useEffect(() => {
    if (result === 'idle') return;
    const timer = setTimeout(() => setResult('idle'), 2_500);
    return () => clearTimeout(timer);
  }, [result]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setResult('copied');
    } catch {
      setResult('failed');
    }
  };

  const Icon = result === 'copied' ? Check : Link2;
  return (
    <button type="button" className="button" onClick={() => void copy()}>
      <Icon size={16} aria-hidden="true" />
      <span aria-live="polite">
        {result === 'copied'
          ? 'Link copied'
          : result === 'failed'
            ? 'Copy the address bar'
            : 'Copy link'}
      </span>
    </button>
  );
}

const windowLabel = (seconds: number) => `${seconds / 60} min`;

export function FilterControls() {
  const { store } = useStreamContext();
  const filters = useStream((s) => s.filters);

  return (
    <div className="toolbar" role="group" aria-label="Filters">
      <label className="field field-severity">
        <span>Severity</span>
        <select
          value={filters.severity}
          onChange={(e) => store.setFilters({ severity: e.target.value as Severity | 'all' })}
        >
          <option value="all">All severities</option>
          {SEVERITIES.map((severity) => (
            <option key={severity} value={severity}>
              {capitalize(severity)}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Category</span>
        <select
          value={filters.category}
          onChange={(e) => store.setFilters({ category: e.target.value as Category | 'all' })}
        >
          <option value="all">All categories</option>
          {CATEGORIES.map((category) => (
            <option key={category} value={category}>
              {capitalize(category)}
            </option>
          ))}
        </select>
      </label>
      <SourceSelect />
      <fieldset className="field">
        <legend>Time window</legend>
        <div className="segmented">
          {TIME_WINDOWS_SECONDS.map((seconds) => (
            <label key={seconds}>
              <input
                type="radio"
                name="window"
                checked={filters.windowSeconds === seconds}
                onChange={() => store.setFilters({ windowSeconds: seconds })}
              />
              <span>{windowLabel(seconds)}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="toolbar-actions">
        {hasActiveFilters(filters) && (
          <button
            type="button"
            className="button"
            onClick={() => store.setFilters(CLEARED_FILTERS)}
          >
            <FilterX size={16} aria-hidden="true" />
            Clear filters
          </button>
        )}
        <CopyLinkButton />
      </div>
    </div>
  );
}
