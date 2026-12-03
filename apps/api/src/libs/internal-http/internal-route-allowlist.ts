/**
 * Who may call which internal route. Each service that calls another holds
 * only its own token (`INTERNAL_TOKEN_<CALLER>`); the service that answers
 * holds the tokens of the callers this table lets in, and nothing else.
 */
export const INTERNAL_CALLERS = [
  'workspace',
  'billing',
  'conference',
  'realtime-translate',
] as const;
export type InternalCaller = (typeof INTERNAL_CALLERS)[number];

/** An internal route family, by the canonical path prefix it answers under. */
export interface InternalRoute {
  prefix: string;
  callers: readonly InternalCaller[];
}

/** Longest prefix first, so a route is matched by its most specific entry. */
export const INTERNAL_ROUTES: readonly InternalRoute[] = [
  {
    prefix: '/internal/identity/users/lookup',
    callers: ['workspace', 'billing'],
  },
  {
    prefix: '/internal/identity/users/',
    callers: ['workspace', 'billing', 'conference', 'realtime-translate'],
  },
  {
    prefix: '/internal/identity/jwks',
    callers: ['workspace', 'billing', 'conference', 'realtime-translate'],
  },
  {
    prefix: '/internal/billing/ledger/',
    callers: ['realtime-translate', 'conference', 'workspace'],
  },
];

/** The env key holding a caller's token. */
export const internalTokenEnvKey = (caller: InternalCaller): string =>
  `INTERNAL_TOKEN_${caller.toUpperCase().replace(/-/g, '_')}`;

export const isInternalCaller = (value: unknown): value is InternalCaller =>
  typeof value === 'string' &&
  (INTERNAL_CALLERS as readonly string[]).includes(value);

/** The route family a canonical path belongs to, or null when none does. */
export function internalRouteFor(path: string): InternalRoute | null {
  return INTERNAL_ROUTES.find((route) => path.startsWith(route.prefix)) ?? null;
}
