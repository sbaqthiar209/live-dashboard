import { useSourceCatalog } from '../hooks/sourceCatalogContext.ts';
import type { TelemetryEvent } from '../types/event.ts';
import { capitalize, formatDateTime, formatMs } from '../utils/helpers.ts';
import { Modal } from './Modal.tsx';
import { SEVERITY_ICONS } from './severity.ts';

export function EventDetail({ event, onClose }: { event: TelemetryEvent; onClose: () => void }) {
  const Icon = SEVERITY_ICONS[event.severity];
  const { catalog } = useSourceCatalog();
  const source = catalog.status === 'ready' ? catalog.data.get(event.source) : undefined;
  const fields: [string, string][] = [
    ['Time', formatDateTime(event.timestamp)],
    ['Status', capitalize(event.status)],
    ['Category', capitalize(event.category)],
    ['Source', source ? source.name : event.source],
    [
      'About the source',
      source?.description ?? (catalog.status === 'loading' ? 'Loading' : 'Not available'),
    ],
    ['Entity', event.entityId],
    ['Response time', formatMs(event.value)],
    ['Event ID', event.id],
  ];

  return (
    <Modal title="Event detail" onClose={onClose}>
      <p className={`detail-severity severity-${event.severity}`}>
        <Icon size={18} aria-hidden="true" />
        {capitalize(event.severity)}
      </p>
      <p className="detail-message">{event.message}</p>
      <dl className="facts">
        {fields.map(([term, value]) => (
          <div key={term}>
            <dt>{term}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </Modal>
  );
}
