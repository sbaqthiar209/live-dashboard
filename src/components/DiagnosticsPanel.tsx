import { Unplug, Zap } from 'lucide-react';
import { useState } from 'react';
import {
  BUFFER_SIZES,
  FLUSH_INTERVALS_MS,
  type BufferSize,
  type FlushInterval,
} from '../config.ts';
import { useStream, useStreamContext } from '../hooks/streamContext.ts';
import type { Simulator, SimulatorSettings } from '../types/simulator.ts';
import { formatCount } from '../utils/helpers.ts';
import { Modal } from './Modal.tsx';

const RATES = [1, 25, 100, 1_000, 5_000] as const;

function DisplaySettings() {
  const { store } = useStreamContext();
  const settings = useStream((s) => s.settings);
  return (
    <section>
      <h3>Display</h3>
      <label className="field">
        <span>Rows kept in the event list</span>
        <select
          value={settings.bufferSize}
          onChange={(e) => store.setSettings({ bufferSize: Number(e.target.value) as BufferSize })}
        >
          {BUFFER_SIZES.map((size) => (
            <option key={size} value={size}>
              {formatCount(size)}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Screen update interval</span>
        <select
          value={settings.flushIntervalMs}
          onChange={(e) =>
            store.setSettings({ flushIntervalMs: Number(e.target.value) as FlushInterval })
          }
        >
          {FLUSH_INTERVALS_MS.map((ms) => (
            <option key={ms} value={ms}>
              {formatCount(ms)} ms
            </option>
          ))}
        </select>
      </label>
    </section>
  );
}

function SimulatorControls({ simulator }: { simulator: Simulator }) {
  const [settings, setSettings] = useState(simulator.getSettings);
  const update = (changes: Partial<SimulatorSettings>) => {
    simulator.update(changes);
    setSettings(simulator.getSettings());
  };
  const toggles = [
    ['outage', 'Server outage (refuse connections)'],
    ['silent', 'Silent feed (open but sends nothing)'],
    ['malformed', 'Include invalid records'],
  ] as const;

  return (
    <section>
      <h3>Simulated source</h3>
      <p className="panel-note">Use these to test load and failure handling.</p>
      <label className="field">
        <span>Events per second</span>
        <select value={settings.rate} onChange={(e) => update({ rate: Number(e.target.value) })}>
          {RATES.map((rate) => (
            <option key={rate} value={rate}>
              {formatCount(rate)}
            </option>
          ))}
        </select>
      </label>
      {toggles.map(([key, label]) => (
        <label key={key} className="check">
          <input
            type="checkbox"
            checked={settings[key]}
            onChange={(e) => update({ [key]: e.target.checked })}
          />
          {label}
        </label>
      ))}
      <div className="button-row">
        <button type="button" className="button" onClick={simulator.burst}>
          <Zap size={16} aria-hidden="true" />
          Send burst of 5,000
        </button>
        <button type="button" className="button" onClick={simulator.drop}>
          <Unplug size={16} aria-hidden="true" />
          Drop connection
        </button>
      </div>
    </section>
  );
}

function Counters() {
  const d = useStream((s) => s.diagnostics);
  const rows: [string, number][] = [
    ['Messages received', d.received],
    ['Events accepted', d.accepted],
    ['Invalid messages rejected', d.rejected],
    ['Discarded under load', d.discarded],
    ['Duplicates ignored', d.duplicates],
    ['Too old to show', d.expired],
    ['Waiting in queue', d.queueDepth],
    ['Rows held in memory', d.buffered],
    ['Screen updates', d.updates],
    ['Reconnect attempts', d.reconnects],
  ];
  return (
    <section>
      <h3>Diagnostics</h3>
      <dl className="facts">
        {rows.map(([term, value]) => (
          <div key={term}>
            <dt>{term}</dt>
            <dd data-testid={`count-${term}`}>{formatCount(value)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function DiagnosticsPanel({ onClose }: { onClose: () => void }) {
  const { simulator } = useStreamContext();
  return (
    <Modal title="Settings and diagnostics" onClose={onClose}>
      <DisplaySettings />
      {simulator && <SimulatorControls simulator={simulator} />}
      <Counters />
    </Modal>
  );
}
