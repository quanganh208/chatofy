/**
 * The edits a reader makes to who is in a conversation and who said what. Never
 * locked while running, unlike the settings a session starts with: people join a
 * conversation midway, and a roster that locked when the microphone opened would be
 * useless in the case it exists for.
 */
export interface SessionSpeakerActions {
  /** Adds a person under a numbered placeholder name in the reader's language. */
  addSpeaker: () => void;
  renameSpeaker: (speakerId: string, label: string) => void;
  /** Refused by the reducer while a turn still names them. */
  removeSpeaker: (speakerId: string) => void;
  attributeTurn: (sessionId: string, speakerId: string) => void;
  unattributeTurn: (sessionId: string) => void;
}
