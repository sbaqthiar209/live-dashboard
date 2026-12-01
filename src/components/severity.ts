import { CircleX, Info, OctagonAlert, TriangleAlert, type LucideIcon } from 'lucide-react';
import type { Severity } from '../types/event.ts';

/** Each level has its own icon shape, so colour is never the only signal. */
export const SEVERITY_ICONS: Record<Severity, LucideIcon> = {
  critical: OctagonAlert,
  error: CircleX,
  warning: TriangleAlert,
  info: Info,
};
