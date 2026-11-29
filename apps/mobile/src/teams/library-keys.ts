/**
 * Cache keys for the two shared libraries, one entry per workspace: switching from
 * personal to a team (or between teams) reads that workspace's list rather than
 * showing the previous one's. `exact` invalidation of a key refreshes one workspace.
 */

export const glossaryKey = (teamId: string | undefined) =>
  ['glossaries', teamId ?? 'personal'] as const;

export const contextKey = (teamId: string | undefined) =>
  ['translation-contexts', teamId ?? 'personal'] as const;
