/**
 * Which library the reader is working in: their own (personal) or one team's — web's
 * workspace switcher, on the phone. Glossaries and AI Contexts are read and written in
 * the chosen workspace; history, meetings and credits are always the reader's own.
 *
 * The choice is remembered on the phone. A remembered team the reader has since left
 * (or that was deleted) falls back to personal as soon as the team list answers.
 */

import { createContext, use, useCallback, useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import * as SecureStore from 'expo-secure-store';
import type { TeamSummary } from '@chatofy/types';
import { listTeams } from '@/clients/teams-api-client';
import { useAuth } from '@/providers/auth-provider';

const KEY = 'chatofy.workspace';
export const teamsQueryKey = ['teams'] as const;

function readRemembered(): string | null {
  try {
    return SecureStore.getItem(KEY);
  } catch {
    return null;
  }
}

function remember(teamId: string | null): void {
  try {
    if (teamId) SecureStore.setItem(KEY, teamId);
    else void SecureStore.deleteItemAsync(KEY);
  } catch {
    // Only the next cold start's choice depends on it.
  }
}

interface WorkspaceValue {
  /** The chosen team, or null for the personal workspace. */
  team: TeamSummary | null;
  /** The team id library calls take; undefined in the personal workspace. */
  teamId: string | undefined;
  teams: TeamSummary[];
  teamsLoading: boolean;
  /** The team list could not be read; `retryTeams` asks again. */
  teamsFailed: boolean;
  retryTeams: () => void;
  select: (teamId: string | null) => void;
}

const WorkspaceContext = createContext<WorkspaceValue | null>(null);

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const [chosen, setChosen] = useState<string | null>(readRemembered);
  const query = useQuery({
    queryKey: teamsQueryKey,
    queryFn: listTeams,
    enabled: session !== null,
  });
  const { refetch } = query;
  const teams = useMemo(() => query.data?.teams ?? [], [query.data]);
  // Until the list answers, nothing is shown as a team: a stale id must not scope a write.
  const team = teams.find((t) => t.id === chosen) ?? null;

  const select = useCallback((teamId: string | null) => {
    setChosen(teamId);
    remember(teamId);
  }, []);

  const value = useMemo(
    () => ({
      team,
      teamId: team?.id,
      teams,
      teamsLoading: session !== null && query.isPending,
      teamsFailed: query.isError,
      retryTeams: () => void refetch(),
      select,
    }),
    [team, teams, session, query.isPending, query.isError, refetch, select],
  );
  return <WorkspaceContext value={value}>{children}</WorkspaceContext>;
}

export function useWorkspace(): WorkspaceValue {
  const value = use(WorkspaceContext);
  if (!value) throw new Error('useWorkspace must be used inside WorkspaceProvider');
  return value;
}
