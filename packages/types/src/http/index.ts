// HTTP contract barrel — named re-exports (NOT `export *`) so the root barrel
// can compose domain + http + events without star-export name collisions.

// Response envelope: schemas (runtime values) + inferred types.
export {
  errorCodeSchema,
  paginationSchema,
  apiMetaSchema,
  apiErrorSchema,
  apiErrorResponseSchema,
  apiSuccessSchema,
  apiResponseSchema,
} from './response.js';
export type {
  ErrorCode,
  Pagination,
  ApiMeta,
  ApiError,
  ApiErrorResponse,
  ApiSuccess,
  ApiResponse,
} from './response.js';

// Auth contracts.
export {
  loginRequestSchema,
  registerRequestSchema,
  passwordSchema,
  emailSchema,
  linkTokenSchema,
  AUTH_LIMITS,
  verifyEmailRequestSchema,
  forgotPasswordRequestSchema,
  resetPasswordRequestSchema,
  changePasswordRequestSchema,
  requestLocaleSchema,
  updateMeRequestSchema,
  uploadAvatarRequestSchema,
  authMessageSchema,
  authMessageCodeSchema,
  VERIFY_EMAIL_MESSAGES,
  googleLoginRequestSchema,
  authTokenSchema,
  authSessionSchema,
  refreshRequestSchema,
  revokeRequestSchema,
  extensionCodeRequestSchema,
  extensionCodeSchema,
  extensionTokenRequestSchema,
} from './auth.js';
export type {
  AuthMessageCode,
  UpdateMeRequest,
  UploadAvatarRequest,
  LoginRequest,
  RegisterRequest,
  VerifyEmailRequest,
  ForgotPasswordRequest,
  ResetPasswordRequest,
  ChangePasswordRequest,
  AuthMessage,
  GoogleLoginRequest,
  AuthToken,
  AuthSession,
  RefreshRequest,
  RevokeRequest,
  ExtensionCodeRequest,
  ExtensionCode,
  ExtensionTokenRequest,
} from './auth.js';

// Meta contracts — the root service descriptor at GET /.
export { serviceDescriptorSchema } from './meta.js';
export type { ServiceDescriptor } from './meta.js';

// Translate contracts. (languagePairSchema/LanguagePair are owned by the domain
// barrel — not re-exported here to avoid a duplicate-name conflict.)
export {
  translateRequestSchema,
  translateResponseSchema,
  ttsVoiceSchema,
  ttsVoiceCatalogSchema,
  voicePreviewRequestSchema,
  voicePreviewResponseSchema,
} from './translate.js';
export type {
  TranslateRequest,
  TranslateResponse,
  TtsVoice,
  TtsVoiceCatalog,
  VoicePreviewRequest,
  VoicePreviewResponse,
} from './translate.js';

// Meeting-minutes contracts. (meetingMinutesSchema/MeetingMinutes and the
// action-item + status schemas are owned by the domain barrel — not re-exported
// here, to avoid a duplicate-name conflict.)
export {
  MINUTES_LIMITS,
  minutesSourceTurnSchema,
  generateMinutesRequestSchema,
  minutesResponseSchema,
} from './minutes.js';
export type { MinutesSourceTurn, GenerateMinutesRequest, MinutesResponse } from './minutes.js';

// Conversation-history contracts. (conversationSchema/Conversation and the
// summary + turn schemas are owned by the domain barrel — not re-exported here,
// to avoid a duplicate-name conflict.)
export {
  HISTORY_LIMITS,
  SEARCH_LIMITS,
  conversationSearchQuerySchema,
  escapeLikePattern,
  normalizeForSearch,
  saveConversationTurnSchema,
  saveConversationRequestSchema,
  renameConversationRequestSchema,
  uploadConversationAudioQuerySchema,
  conversationListResponseSchema,
  conversationResponseSchema,
  conversationSummaryResponseSchema,
} from './conversations.js';
export type {
  SaveConversationTurn,
  SaveConversationRequest,
  RenameConversationRequest,
  UploadConversationAudioQuery,
  ConversationListResponse,
  ConversationResponse,
  ConversationSummaryResponse,
} from './conversations.js';

// Translation-context contracts. The glossary entry and style enum are the
// socket's own schemas, imported rather than restated — see the header of
// translation-contexts.ts.
export {
  CONTEXT_LIMITS,
  saveTranslationContextRequestSchema,
  translationContextSchema,
  translationContextListResponseSchema,
  readTranslationContextList,
  readableTranslationContextListSchema,
  availableTranslationContextsResponseSchema,
  readableAvailableTranslationContextsSchema,
} from './translation-contexts.js';
export type {
  SaveTranslationContextRequest,
  TranslationContext,
  TranslationContextListResponse,
  AvailableTranslationContexts,
} from './translation-contexts.js';

// Conference contracts.
export {
  createConferenceRequestSchema,
  conferenceParticipantSchema,
  conferenceResponseSchema,
  conferenceDetailResponseSchema,
  conferenceListResponseSchema,
  conferenceMinutesResponseSchema,
  storedConferenceMinutesResponseSchema,
  conferenceEndedAt,
  conferenceDurationMinutes,
} from './conference.js';
export type {
  CreateConferenceRequest,
  ConferenceParticipant,
  ConferenceResponse,
  ConferenceDetailResponse,
  ConferenceListResponse,
  ConferenceMinutesResponse,
  StoredConferenceMinutesResponse,
} from './conference.js';

// Standalone Glossary contracts — named collections of term pairs managed
// independently of TranslationContext.
export {
  GLOSSARY_LIMITS,
  filterGlossaryItems,
  saveGlossaryRequestSchema,
  patchGlossaryRequestSchema,
  glossarySchema,
  glossaryListResponseSchema,
  saveGlossaryItemRequestSchema,
  glossaryItemSchema,
  glossaryItemListResponseSchema,
} from './glossaries.js';
export type {
  SaveGlossaryRequest,
  PatchGlossaryRequest,
  Glossary,
  GlossaryListResponse,
  SaveGlossaryItemRequest,
  GlossaryItem,
  GlossaryItemListResponse,
} from './glossaries.js';

// Teams: roles, limits, and the team and member contracts.
export {
  teamRoleSchema,
  TEAM_LIMITS,
  teamIdSchema,
  teamNameSchema,
  createTeamRequestSchema,
  renameTeamRequestSchema,
  teamSummarySchema,
  teamListResponseSchema,
  teamResponseSchema,
  teamMemberSchema,
  teamMemberListResponseSchema,
  teamMemberResponseSchema,
  changeMemberRoleRequestSchema,
} from './teams.js';
export type {
  TeamRole,
  CreateTeamRequest,
  RenameTeamRequest,
  TeamSummary,
  TeamListResponse,
  TeamResponse,
  TeamMemberEntry,
  TeamMemberListResponse,
  TeamMemberResponse,
  ChangeMemberRoleRequest,
} from './teams.js';

// Team invite contracts.
export {
  inviteRoleSchema,
  createTeamInviteRequestSchema,
  teamInviteSchema,
  teamInviteResponseSchema,
  teamInviteListResponseSchema,
  teamInviteTokenSchema,
  inviteTokenRequestSchema,
  invitePreviewStatusSchema,
  inviteRefusalStatusSchema,
  invitePreviewResponseSchema,
  acceptInviteResponseSchema,
} from './team-invites.js';
export type {
  InviteRole,
  CreateTeamInviteRequest,
  TeamInvite,
  TeamInviteResponse,
  TeamInviteListResponse,
  InviteTokenRequest,
  InvitePreviewStatus,
  InviteRefusalStatus,
  InvitePreviewResponse,
  AcceptInviteResponse,
} from './team-invites.js';

// AI credits, plans and checkout contracts.
export {
  CREDIT_SECONDS_PER_CREDIT,
  creditsFromSeconds,
  paymentRailSchema,
  railStatusSchema,
  planKindSchema,
  planSchema,
  planListResponseSchema,
  creditBalanceSchema,
  creditUsageKindSchema,
  creditUsageEntrySchema,
  creditUsageListResponseSchema,
  creditUsageListReadSchema,
  createCheckoutRequestSchema,
  checkoutResponseSchema,
  checkoutOrderStatusSchema,
  checkoutOrderSchema,
  billingPortalResponseSchema,
} from './billing.js';
export type {
  PaymentRail,
  RailStatus,
  PlanKind,
  Plan,
  PlanListResponse,
  CreditBalance,
  CreditUsageKind,
  CreditUsageEntry,
  CreditUsageListResponse,
  CreditUsageListRead,
  CreateCheckoutRequest,
  CheckoutResponse,
  CheckoutOrderStatus,
  CheckoutOrder,
  BillingPortalResponse,
} from './billing.js';

// Account preferences — one document per user, shared by every client.
export {
  PREFERENCES_LIMITS,
  themeChoiceSchema,
  translateModeSchema,
  captionSizeSchema,
  languageVoicePreferenceSchema,
  languageVoicePatchSchema,
  callPreferencesSchema,
  surfacePairsSchema,
  userPreferencesSchema,
  userPreferencesPatchSchema,
  updatePreferencesRequestSchema,
  preferencesResponseSchema,
  preferencesReadResponseSchema,
  defaultUserPreferences,
  parseUserPreferences,
  mergePreferences,
  combinePreferencePatches,
  preferencesByteLength,
} from './preferences.js';
export type {
  ThemeChoice,
  TranslateModePreference,
  CaptionSizePreference,
  LanguageVoicePreference,
  LanguageVoicePatch,
  CallPreferencesDocument,
  SurfacePairs,
  PreferenceSurface,
  UserPreferences,
  UserPreferencesPatch,
  UpdatePreferencesRequest,
  PreferencesResponse,
  PreferencesReadResponse,
} from './preferences.js';
