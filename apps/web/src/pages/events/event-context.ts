import type { EventDetail } from '@hamcomms/shared';
import { useOutletContext } from 'react-router';

/** The event being shown, for the pages inside the event layout. */
export const useCurrentEvent = () => useOutletContext<EventDetail>();
