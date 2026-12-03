import type { RaceDetail } from '@raceorg/shared';
import { useOutletContext } from 'react-router';

/** The race being shown, for the pages inside the race layout. */
export const useCurrentRace = () => useOutletContext<RaceDetail>();
