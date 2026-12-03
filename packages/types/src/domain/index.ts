// Domain barrel — named re-exports (schemas as values, types separately) so the
// root barrel can compose domain + http + events without star-export collisions.
export { userSchema } from './user.js';
export type { User } from './user.js';

export { speakerRoleSchema } from './session.js';
export type { SpeakerRole } from './session.js';

export {
  LANGUAGES,
  LANGUAGE_CODES,
  languageCodeSchema,
  languagePairOf,
  allLanguagePairs,
  reversePair,
  samePair,
  languagePairSchema,
  DEFAULT_LANGUAGE_PAIR,
  pairLanguages,
  translationTargets,
  roomTargets,
  defaultTargetFor,
  speakerRoleFor,
  toLanguageCode,
  conversationLanguagesSchema,
  sourceLanguagesSchema,
  translationMapSchema,
  AUTO_DETECT,
  sessionLanguagePairSchema,
  IDENTIFIABLE_LANGUAGES,
  turnCandidates,
  canIdentify,
  canRunTwoWay,
  canAutoDetectInto,
  storedLanguages,
  representablePair,
  detectConversationLanguages,
  isAutoDetectConversation,
} from './languages.js';
export type {
  LanguageCode,
  LanguageTable,
  LanguagePair,
  SessionLanguagePair,
} from './languages.js';

export { languagePairFromStoredDirection } from './stored-language-pair.js';

export {
  HAN_CHARACTER,
  UNSPACED_SCRIPT,
  hasHan,
  unspacedWordCount,
  wordsOf,
} from './script-words.js';

export { joinAtSeams } from './seam-join.js';

export { transcriptSegmentSchema, voiceGenderSchema, DEFAULT_VOICE_GENDER } from './transcript.js';
export type { TranscriptSegment, VoiceGender } from './transcript.js';

export { micProcessingSchema, DEFAULT_MIC_PROCESSING } from './mic-processing.js';
export type { MicProcessing } from './mic-processing.js';

export {
  minutesStatusSchema,
  actionItemSchema,
  minutesContentSchema,
  meetingMinutesSchema,
  conferenceMinutesSchema,
} from './minutes.js';
export type {
  MinutesStatus,
  ActionItem,
  MinutesContent,
  MeetingMinutes,
  ConferenceMinutes,
} from './minutes.js';

export {
  conversationTurnSchema,
  conversationSummarySchema,
  conversationSchema,
  conversationKindSchema,
  conversationModeSchema,
  primaryTranslation,
} from './conversation.js';
export type {
  ConversationTurn,
  ConversationSummary,
  Conversation,
  ConversationKind,
  StoredConversationMode,
} from './conversation.js';
