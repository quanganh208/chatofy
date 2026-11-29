/**
 * The cache keys Billing's reads live under, shared by every screen that shows the
 * balance (Home's credit line, More, Billing) so a purchase refreshes them all at once.
 */

export const creditQueryKeys = {
  balance: ['billing', 'me'] as const,
  usage: ['billing', 'usage'] as const,
  plans: ['billing', 'plans'] as const,
};
