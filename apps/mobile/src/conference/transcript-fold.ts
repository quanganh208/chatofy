/**
 * Folds the peers' transient subtitles into an accumulating transcript, for the
 * call's transcript sheet.
 *
 * The hook replaces a turn's subtitle with each cumulative frame and clears it a
 * moment after the turn closes, so the only durable record is what the call view
 * captures as it sees each value. Frames of the same turn update the SAME entry in
 * place — one utterance is one line. A different turn id, or a cleared caption,
 * closes the entry, so the speaker's next turn starts a fresh line.
 */

/** One line of the transcript sheet. */
export interface TranscriptEntry {
  /** Stable key for the turn — `${speakerSocketId}:${n}`. */
  id: string;
  speaker: string;
  text: string;
}

/** The fields of a peer the fold reads. */
interface SubtitledPeer {
  displayName: string;
  subtitle: string | undefined;
  subtitleTurnId: string | undefined;
}

/** Per-speaker accumulation state: the open entry and its turn, or null once it closes. */
export type OpenEntries = Map<string, { id: string; turnId: string | undefined } | null>;

export function foldTranscript(
  peers: ReadonlyMap<string, SubtitledPeer>,
  prev: TranscriptEntry[],
  open: OpenEntries,
  seq: { n: number },
): { entries: TranscriptEntry[]; changed: boolean } {
  let changed = false;
  let next = prev;
  for (const [socketId, peer] of peers) {
    const text = peer.subtitle;
    const turnId = peer.subtitleTurnId;
    const current = open.get(socketId) ?? null;

    if (!text) {
      // Caption cleared → close the open entry so the next turn gets a new line.
      if (current !== null) open.set(socketId, null);
      continue;
    }

    if (current === null || current.turnId !== turnId) {
      // New turn for this speaker → append a fresh entry.
      const id = `${socketId}:${seq.n++}`;
      open.set(socketId, { id, turnId });
      next = next === prev ? [...prev] : next;
      next.push({ id, speaker: peer.displayName, text });
      changed = true;
    } else {
      // Same turn continuing → replace the open entry's text in place.
      const idx = next.findIndex((e) => e.id === current.id);
      const entry = idx >= 0 ? next[idx] : undefined;
      if (entry && entry.text !== text) {
        next = next === prev ? [...prev] : next;
        next[idx] = { ...entry, text, speaker: peer.displayName };
        changed = true;
      }
    }
  }
  return { entries: next, changed };
}
