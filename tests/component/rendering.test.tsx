import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Profiler } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FilterControls } from '../../src/components/FilterControls.tsx';
import { KpiCards } from '../../src/components/KpiCards.tsx';
import { SourceCatalogContext } from '../../src/hooks/sourceCatalogContext.ts';
import { StreamContext } from '../../src/hooks/streamContext.ts';
import { createStreamStore } from '../../src/store/streamStore.ts';
import { raw } from '../unit/factory.ts';

afterEach(cleanup);

function setup() {
  const store = createStreamStore();
  store.setConnection({ state: 'live', attempt: 0, retryAt: null, errorCode: null });
  const send = () =>
    act(() => {
      store.ingest(raw({ timestamp: Date.now(), severity: 'critical' }));
      store.flush();
    });
  send();
  return { store, send, value: { store, retry: () => undefined, simulator: null } };
}

/** Measured with the React Profiler: only widgets whose data changed commit again. */
describe('render isolation', () => {
  it('commits the summary cards on new data but not the filter controls', () => {
    const t = setup();
    const commits = { cards: 0, filters: 0 };
    render(
      <StreamContext value={t.value}>
        <Profiler id="filters" onRender={() => (commits.filters += 1)}>
          <FilterControls />
        </Profiler>
        <Profiler id="cards" onRender={() => (commits.cards += 1)}>
          <KpiCards />
        </Profiler>
      </StreamContext>,
    );
    const before = { ...commits };
    for (let i = 0; i < 10; i += 1) t.send();
    expect(commits.filters - before.filters).toBe(0);
    expect(commits.cards - before.cards).toBe(10);
  });
});

describe('source catalogue states', () => {
  const id = 'perimeter-gateway';

  it('shows names once loaded', () => {
    const t = setup();
    const data = new Map([[id, { id, name: 'Perimeter gateway', description: 'Entry points' }]]);
    render(
      <StreamContext value={t.value}>
        <SourceCatalogContext value={{ catalog: { status: 'ready', data }, reload: vi.fn() }}>
          <FilterControls />
        </SourceCatalogContext>
      </StreamContext>,
    );
    expect(screen.getByRole('option', { name: 'Perimeter gateway' })).toBeTruthy();
  });

  it('falls back to identifiers and offers a retry on failure', async () => {
    const t = setup();
    const reload = vi.fn();
    render(
      <StreamContext value={t.value}>
        <SourceCatalogContext value={{ catalog: { status: 'error', error: 'network' }, reload }}>
          <FilterControls />
        </SourceCatalogContext>
      </StreamContext>,
    );
    expect(screen.getByRole('option', { name: id })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Names unavailable. Retry' }));
    expect(reload).toHaveBeenCalled();
  });
});
