import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { Dashboard } from '../../src/components/Dashboard.tsx';
import { StreamContext } from '../../src/hooks/streamContext.ts';
import { createStreamStore } from '../../src/store/streamStore.ts';
import type { ConnectionState, Filters } from '../../src/types/event.ts';
import { DEFAULT_FILTERS } from '../../src/utils/filters.ts';
import { raw } from '../unit/factory.ts';

// The canvas chart is covered by the browser tests.
vi.mock('uplot', () => ({
  default: class {
    setData() {}
    setSize() {}
    destroy() {}
  },
}));

beforeAll(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  // jsdom has no layout, so give the virtual list a size to measure.
  for (const [name, size] of [
    ['offsetHeight', 400],
    ['clientHeight', 400],
    ['offsetWidth', 900],
    ['clientWidth', 900],
  ] as const) {
    Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get: () => size });
  }
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
});

afterEach(cleanup);

const ALL_LEVELS: Filters = { ...DEFAULT_FILTERS, severity: 'all' };

function setup(filters: Filters = ALL_LEVELS) {
  const store = createStreamStore(filters);
  const retry = vi.fn();
  render(
    <StreamContext value={{ store, retry, simulator: null }}>
      <Dashboard />
    </StreamContext>,
  );
  const connect = (state: ConnectionState) =>
    act(() => store.setConnection({ state, attempt: 1, retryAt: null, errorCode: null }));
  const send = (...records: Record<string, unknown>[]) =>
    act(() => {
      for (const record of records) store.ingest(raw({ timestamp: Date.now(), ...record }));
      store.flush();
    });
  return { store, retry, connect, send, user: userEvent.setup() };
}

const state = () => screen.getByTestId('connection-state').textContent;

describe('Dashboard', () => {
  it('shows loading without any figures while connecting', () => {
    setup();
    expect(state()).toBe('Connecting');
    expect(screen.getByText('Connecting to the live feed')).toBeTruthy();
    expect(screen.queryByTestId('kpi-Events')).toBeNull();
    expect(screen.getByRole('button', { name: 'Pause' })).toHaveProperty('disabled', true);
  });

  it('offers a retry when the first connection fails', async () => {
    const t = setup();
    t.connect('error');
    await t.user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(t.retry).toHaveBeenCalled();
  });

  it('shows an empty feed as waiting, not as an error', () => {
    const t = setup();
    t.connect('live');
    expect(screen.getByText('Connected. Waiting for events.')).toBeTruthy();
  });

  it('renders streamed markup as text', () => {
    const t = setup();
    t.connect('live');
    const hostile = '<img src=x onerror="window.hacked=1">';
    t.send({ message: hostile });
    expect(screen.getByText(hostile)).toBeTruthy();
    expect(document.querySelector('img')).toBeNull();
  });

  it('filters from a severity card and resets', async () => {
    const t = setup();
    t.connect('live');
    t.send({ severity: 'info' }, { severity: 'info' }, { severity: 'critical' });
    await t.user.click(screen.getByTestId('kpi-Critical'));
    expect(screen.getByTestId('kpi-Critical').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('feed-count').textContent).toBe('1 matching events');
    expect(within(screen.getByTestId('kpi-Info')).getByText('2')).toBeTruthy();
    await t.user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(screen.getByTestId('feed-count').textContent).toBe('3 matching events');
  });

  it('opens on critical events and can show every level', async () => {
    const t = setup(DEFAULT_FILTERS);
    t.connect('live');
    t.send({ severity: 'info' });
    expect(screen.getByLabelText('Severity')).toHaveProperty('value', 'critical');
    expect(screen.getByText('No matching critical events in this window')).toBeTruthy();
    t.send({ severity: 'critical' });
    expect(screen.getByTestId('feed-count').textContent).toBe('1 matching events');
    const [clear] = screen.getAllByRole('button', { name: 'Clear filters' });
    if (clear) await t.user.click(clear);
    expect(screen.getByTestId('feed-count').textContent).toBe('2 matching events');
  });

  it('explains when filters match nothing', async () => {
    const t = setup();
    t.connect('live');
    t.send({});
    await t.user.selectOptions(screen.getByLabelText('Category'), 'fraud');
    expect(screen.getByText('No events match these filters')).toBeTruthy();
  });

  it('pauses, counts new events and resumes', async () => {
    const t = setup();
    t.connect('live');
    t.send({});
    await t.user.click(screen.getByRole('button', { name: 'Pause' }));
    t.send({}, {});
    expect(state()).toBe('Paused');
    expect(screen.getByText(/2 new events since/)).toBeTruthy();
    expect(screen.getByTestId('feed-count').textContent).toBe('1 matching events');
    await t.user.click(screen.getByRole('button', { name: 'Resume' }));
    expect(screen.getByTestId('feed-count').textContent).toBe('3 matching events');
  });

  it('toggles pause with the space key', async () => {
    const t = setup();
    t.connect('live');
    await t.user.keyboard(' ');
    expect(state()).toBe('Paused');
    await t.user.keyboard(' ');
    expect(state()).toBe('Live');
  });

  it('keeps old data visible and marked while reconnecting', async () => {
    const t = setup();
    t.connect('live');
    t.send({});
    t.connect('reconnecting');
    expect(state()).toBe('Reconnecting');
    expect(screen.getByRole('alert').textContent).toContain('as of');
    expect(within(screen.getByTestId('kpi-Events')).getByText('1')).toBeTruthy();
    expect(within(screen.getByTestId('kpi-Events per second')).getByText('--')).toBeTruthy();
    t.connect('error');
    await t.user.click(screen.getByRole('button', { name: 'Retry now' }));
    expect(t.retry).toHaveBeenCalled();
  });

  it('opens event detail and diagnostics', async () => {
    const t = setup();
    t.connect('live');
    t.send({ message: 'Door forced', entityId: 'door-7' });
    await t.user.click(screen.getByRole('button', { name: /Door forced/ }));
    expect(within(await screen.findByRole('dialog')).getByText('door-7')).toBeTruthy();
    await t.user.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    await t.user.click(screen.getByRole('button', { name: 'Settings and diagnostics' }));
    await t.user.selectOptions(await screen.findByLabelText('Rows kept in the event list'), '200');
    expect(t.store.getState().settings.bufferSize).toBe(200);
  });

  it('warns about discarded events only while the window covers them', () => {
    const t = setup();
    t.connect('live');
    act(() => {
      for (let i = 0; i < 5_001; i += 1) t.store.ingest(raw({ timestamp: Date.now() }));
      t.store.flush();
    });
    expect(screen.getByText('High load.')).toBeTruthy();
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 120_000);
    act(() => t.store.flush());
    expect(screen.queryByText('High load.')).toBeNull();
  });

  it('offers the chart values as a table', async () => {
    const t = setup();
    t.connect('live');
    t.send({ value: 250 });
    await t.user.click(await screen.findByRole('button', { name: 'Show table' }));
    expect(screen.getByRole('table').textContent).toContain('250 ms');
  });
});
