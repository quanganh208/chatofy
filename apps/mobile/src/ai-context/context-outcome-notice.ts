/**
 * An AI Context just saved or deleted in its editor, handed to the list the editor
 * goes back to, which says so — web's "“{name}” saved" and "“{name}” deleted".
 */

import { createHandOff } from '@/components/settings/hand-off';

export type ContextOutcome = { kind: 'saved' | 'deleted'; name: string };

export const contextOutcome = createHandOff<ContextOutcome>();
