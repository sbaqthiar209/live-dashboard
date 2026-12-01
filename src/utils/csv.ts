import type { TelemetryEvent } from '../types/event.ts';

/** Spreadsheets may run a cell that starts with one of these as a formula. */
const FORMULA_START = /^\s*[=+\-@\t\r\uFF1D\uFF0B\uFF0D\uFF20]/;

export function csvCell(value: string | number): string {
  const text = String(value);
  const safe = FORMULA_START.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}

const HEADER = [
  'Time',
  'Severity',
  'Category',
  'Status',
  'Source',
  'Entity',
  'Response time ms',
  'Message',
  'Event ID',
];

export function eventsToCsv(events: readonly TelemetryEvent[]): string {
  const rows = events.map((e) => [
    new Date(e.timestamp).toISOString(),
    e.severity,
    e.category,
    e.status,
    e.source,
    e.entityId,
    e.value,
    e.message,
    e.id,
  ]);
  return [HEADER, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
}

export function downloadCsv(fileName: string, csv: string): void {
  // The byte order mark tells spreadsheets the file is UTF-8.
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}
