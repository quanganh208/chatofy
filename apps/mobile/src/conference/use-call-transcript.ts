/**
 * The call's transcript as screen state: each peer's current subtitle folded into an
 * accumulating list as it changes (`transcript-fold.ts`), for the transcript sheet.
 */

import { useEffect, useRef, useState } from 'react';
import { foldTranscript, type OpenEntries, type TranscriptEntry } from './transcript-fold';
import type { PeerState } from './use-conference-native';

export function useCallTranscript(peers: Map<string, PeerState>): TranscriptEntry[] {
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);
  // Per-speaker open-entry id (null = closed), so partials of one turn collapse to a
  // single line and a cleared caption starts the next line fresh.
  const openEntriesRef = useRef<OpenEntries>(new Map());
  // Monotonic counter for stable entry ids.
  const seqRef = useRef({ n: 0 });

  // The fold advances the refs above, so it runs once per peer change here rather
  // than inside a state updater, which React may call twice.
  const transcriptRef = useRef<TranscriptEntry[]>([]);
  useEffect(() => {
    const { entries, changed } = foldTranscript(
      peers,
      transcriptRef.current,
      openEntriesRef.current,
      seqRef.current,
    );
    if (!changed) return;
    transcriptRef.current = entries;
    setTranscript(entries);
  }, [peers]);

  return transcript;
}
