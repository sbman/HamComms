import type { EventStatus, EventSummary } from '@hamcomms/shared';

/** Each status's tag colours (Style Guide §6.7); colour always comes with words. */
export const STATUS_STYLES: Record<EventStatus, string> = {
  draft: 'border border-dashed border-text-soft text-text-soft',
  planned: 'border border-label text-label',
  open: 'border border-accent-text text-accent-text',
  staffed: 'border border-ok text-ok',
  completed: 'border border-dashed border-label text-label',
  cancelled: 'border border-alert text-alert',
};

/**
 * Who may change an event's status from a list (FR-4.24): its managers (FR-4.2),
 * while it can be changed at all. Only its Event Administrator cancels (FR-4.1).
 */
export function statusRights(event: Pick<EventSummary, 'myRoles' | 'suspended'>) {
  const owner = event.myRoles.includes('owner');
  return {
    canChange: !event.suspended && (owner || event.myRoles.includes('coordinator')),
    canCancel: owner,
  };
}
