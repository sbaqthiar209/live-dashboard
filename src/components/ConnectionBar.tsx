import {
  Activity,
  CircleAlert,
  CirclePause,
  LoaderCircle,
  Moon,
  Pause,
  Play,
  Radio,
  RefreshCw,
  SlidersHorizontal,
  Sun,
  type LucideIcon,
} from 'lucide-react';
import { useEffect } from 'react';
import { CONNECTION } from '../config.ts';
import { useDisplayState, useStream, useStreamContext } from '../hooks/streamContext.ts';
import { useNow } from '../hooks/useNow.ts';
import { useTheme } from '../hooks/useTheme.ts';
import type { DisplayState } from '../types/event.ts';
import { formatAge } from '../utils/helpers.ts';

const STATES: Record<DisplayState, { icon: LucideIcon; label: string; spin?: boolean }> = {
  connecting: { icon: LoaderCircle, label: 'Connecting', spin: true },
  live: { icon: Radio, label: 'Live' },
  paused: { icon: CirclePause, label: 'Paused' },
  reconnecting: { icon: RefreshCw, label: 'Reconnecting', spin: true },
  error: { icon: CircleAlert, label: 'Error' },
};

function ConnectionDetail() {
  const now = useNow();
  const { state, attempt, retryAt } = useStream((s) => s.connection);
  const lastMessageAt = useStream((s) => s.lastMessageAt);

  const parts: string[] = [];
  if (state === 'reconnecting') {
    parts.push(`Attempt ${attempt} of ${CONNECTION.maxAttempts}`);
    if (retryAt) parts.push(`next in ${Math.max(0, Math.ceil((retryAt - now) / 1000))}s`);
  }
  if (lastMessageAt) parts.push(`Last data ${formatAge(now - lastMessageAt)}`);

  return <span className="connection-detail">{parts.join(', ')}</span>;
}

function ConnectionIndicator() {
  const display = useDisplayState();
  const connection = useStream((s) => s.connection.state);
  const { icon: Icon, label, spin } = STATES[display];

  return (
    <div className="connection">
      <span className={`connection-state state-${display}`} data-testid="connection-state">
        <Icon size={16} aria-hidden="true" className={spin ? 'spin' : undefined} />
        {label}
      </span>
      <ConnectionDetail />
      {/* Announces changes only, never the stream of events or the ticking age. */}
      <span className="sr-only" role="status">
        {display === 'paused' ? `Feed paused. Connection ${connection}.` : `Feed ${connection}.`}
      </span>
    </div>
  );
}

function PauseButton() {
  const { store } = useStreamContext();
  const paused = useStream((s) => s.paused);
  const ready = useStream((s) => s.view !== null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || event.repeat || event.ctrlKey || event.metaKey) return;
      const target = event.target as Element | null;
      if (target?.closest('button, a, input, select, textarea, dialog, [tabindex]')) return;
      event.preventDefault();
      if (store.getState().paused) store.resume();
      else store.pause();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [store]);

  return (
    <button
      type="button"
      className="button button-primary"
      onClick={paused ? store.resume : store.pause}
      disabled={!ready}
      title="Shortcut: Space"
    >
      {paused ? <Play size={16} aria-hidden="true" /> : <Pause size={16} aria-hidden="true" />}
      {paused ? 'Resume' : 'Pause'}
    </button>
  );
}

export function ConnectionBar({ onOpenDiagnostics }: { onOpenDiagnostics: () => void }) {
  const { theme, toggle } = useTheme();
  const ThemeIcon = theme === 'dark' ? Sun : Moon;

  return (
    <header className="header">
      <div className="header-inner">
        <div className="brand">
          <Activity size={22} aria-hidden="true" />
          <h1>Sovereign Real-Time Supervision & Telemetry Console</h1>
        </div>
        <ConnectionIndicator />
        <div className="header-actions">
          <PauseButton />
          <button
            type="button"
            className="button button-icon"
            onClick={onOpenDiagnostics}
            aria-label="Settings and diagnostics"
            title="Settings and diagnostics"
          >
            <SlidersHorizontal size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="button button-icon"
            onClick={toggle}
            aria-label={theme === 'dark' ? 'Use light theme' : 'Use dark theme'}
            title={theme === 'dark' ? 'Use light theme' : 'Use dark theme'}
          >
            <ThemeIcon size={18} aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>
  );
}
