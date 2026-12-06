/**
 * What just happened to a team the reader was looking at — left or deleted — handed
 * from the team's screen to the team list it goes back to, which says so.
 */

import { createHandOff } from '@/components/settings/hand-off';

export type TeamOutcome = { kind: 'left' | 'deleted'; name: string };

export const teamOutcome = createHandOff<TeamOutcome>();
