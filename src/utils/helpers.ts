const integer = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 });
const clock = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});
const dateTime = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'medium' });

export const NOT_AVAILABLE = '--';

export const formatCount = (value: number): string => integer.format(value);

export const formatRate = (value: number): string =>
  value >= 100 ? integer.format(value) : decimal.format(value);

export const formatMs = (value: number): string => `${integer.format(value)} ms`;

export const formatClock = (epochMs: number): string => clock.format(epochMs);

export const formatDateTime = (epochMs: number): string => dateTime.format(epochMs);

export function formatAge(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  return `${Math.floor(minutes / 60)}h ago`;
}

export const capitalize = (value: string): string => value.charAt(0).toUpperCase() + value.slice(1);
