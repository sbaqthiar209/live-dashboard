import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  detail: string;
  action?: ReactNode;
  role?: 'status' | 'alert';
}

export function EmptyState({
  icon: Icon,
  title,
  detail,
  action,
  role = 'status',
}: EmptyStateProps) {
  return (
    <div className="empty" role={role}>
      <Icon size={26} aria-hidden="true" />
      <p className="empty-title">{title}</p>
      <p className="empty-detail">{detail}</p>
      {action}
    </div>
  );
}
