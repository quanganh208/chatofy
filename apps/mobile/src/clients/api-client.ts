/**
 * The mobile app's client for the API's enveloped REST routes, built on the shared
 * `@chatofy/api-client` so every response is validated against the same contract
 * the web reads.
 *
 * The bearer comes from the signed-in session on every call, renewed first when it
 * is about to expire; with nobody signed in the call throws `SignedOutError`.
 */

import { z } from 'zod';
import { createApiClient } from '@chatofy/api-client';
import {
  conferenceDetailResponseSchema,
  conferenceMinutesResponseSchema,
  storedConferenceMinutesResponseSchema,
  conversationListResponseSchema,
  conversationResponseSchema,
  conversationSummaryResponseSchema,
  creditBalanceSchema,
  billingPortalResponseSchema,
  checkoutOrderSchema,
  checkoutResponseSchema,
  creditUsageListReadSchema,
  planListResponseSchema,
  glossaryItemListResponseSchema,
  glossaryItemSchema,
  glossaryListResponseSchema,
  glossarySchema,
  minutesResponseSchema,
  readableAvailableTranslationContextsSchema,
  readableTranslationContextListSchema,
  translationContextSchema,
  preferencesReadResponseSchema,
  userSchema,
  voiceGenderSchema,
  type GenerateMinutesRequest,
  type CreateCheckoutRequest,
  type LanguageCode,
  type PatchGlossaryRequest,
  type RenameConversationRequest,
  type SaveGlossaryItemRequest,
  type SaveGlossaryRequest,
  type SaveTranslationContextRequest,
  type SaveConversationRequest,
  type UpdateMeRequest,
  type UploadAvatarRequest,
  type UpdatePreferencesRequest,
  type UserPreferencesPatch,
} from '@chatofy/types';
import { API_BASE_URL } from '@/config/api-base-url';
import { authClient } from './auth-client';

export const api = createApiClient({
  baseUrl: API_BASE_URL,
  getHeaders: async () => ({ authorization: `Bearer ${await authClient.getAccessToken()}` }),
});

/** One room with its participants. 404 for a room the caller neither owns nor joined. */
export function getConference(conferenceId: string) {
  return api.apiFetch(
    `/conference/${encodeURIComponent(conferenceId)}`,
    conferenceDetailResponseSchema,
  );
}

/** A room's stored minutes; `minutes` is null until somebody generates them. */
export function getConferenceMinutes(conferenceId: string) {
  return api.apiFetch(
    `/conference/${encodeURIComponent(conferenceId)}/minutes`,
    storedConferenceMinutesResponseSchema,
  );
}

/** Generate (or regenerate) a room's one stored copy of the minutes, in `language`. */
export function generateConferenceMinutes(conferenceId: string, language: LanguageCode) {
  const body: GenerateMinutesRequest = { language };
  return api.apiFetch(
    `/conference/${encodeURIComponent(conferenceId)}/minutes`,
    conferenceMinutesResponseSchema,
    { method: 'POST', body: JSON.stringify(body) },
  );
}

/**
 * Stores a finished translate conversation under `conversationId`. A PUT, so
 * sending the same id again replaces it: a retry after a dropped response never
 * makes a second copy.
 */
export function saveConversation(conversationId: string, body: SaveConversationRequest) {
  return api.apiFetch(
    `/conversations/${encodeURIComponent(conversationId)}`,
    conversationSummaryResponseSchema,
    { method: 'PUT', body: JSON.stringify(body) },
  );
}

/**
 * The caller's past conversations, newest first. Keyset-paged: pass a previous
 * page's `nextCursor` back as `cursor`; null means that was the last page.
 */
export function listConversations(options: { limit?: number; cursor?: string; q?: string } = {}) {
  const query = new URLSearchParams();
  if (options.limit !== undefined) query.set('limit', String(options.limit));
  if (options.cursor) query.set('cursor', options.cursor);
  // Omitted when empty: a term under the minimum length is a 400, and a cleared box means "list everything".
  if (options.q) query.set('q', options.q);
  const suffix = query.toString();
  return api.apiFetch(
    `/conversations${suffix ? `?${suffix}` : ''}`,
    conversationListResponseSchema,
  );
}

/** One stored conversation with its transcript. 404 for one the caller does not own. */
export function getConversation(conversationId: string) {
  return api.apiFetch(
    `/conversations/${encodeURIComponent(conversationId)}`,
    conversationResponseSchema,
  );
}

/**
 * Renames a stored conversation. Answers with the list row's shape, so a caller can
 * put it straight into a list; 400 when the trimmed title is empty or too long.
 */
export function renameConversation(conversationId: string, body: RenameConversationRequest) {
  return api.apiFetch(
    `/conversations/${encodeURIComponent(conversationId)}`,
    conversationSummaryResponseSchema,
    { method: 'PATCH', body: JSON.stringify(body) },
  );
}

/** The minutes generated earlier for a conversation; throws (404) when there are none. */
export function getConversationMinutes(conversationId: string) {
  return api.apiFetch(
    `/conversations/${encodeURIComponent(conversationId)}/minutes`,
    minutesResponseSchema,
  );
}

/** Generates (or regenerates) a conversation's minutes, written in `language`. */
export function generateConversationMinutes(conversationId: string, language?: LanguageCode) {
  const body: GenerateMinutesRequest = language ? { language } : {};
  return api.apiFetch(
    `/conversations/${encodeURIComponent(conversationId)}/minutes`,
    minutesResponseSchema,
    { method: 'POST', body: JSON.stringify(body) },
  );
}

/** Deletes a conversation and its transcript. Answers 204, which parses as `undefined`. */
export function deleteConversation(conversationId: string) {
  return api.apiFetch(`/conversations/${encodeURIComponent(conversationId)}`, z.undefined(), {
    method: 'DELETE',
  });
}

/** One voice the running speech backend offers; `token` is opaque and only echoed back. */
const ttsVoiceSchema = z.object({
  token: z.string(),
  label: z.string(),
  gender: voiceGenderSchema,
});
const ttsVoicesResponseSchema = z.object({ voices: z.array(ttsVoiceSchema) });
export type TtsVoice = z.infer<typeof ttsVoiceSchema>;

/** Voices available for a language. */
export function listVoices(language: LanguageCode) {
  return api.apiFetch(`/translate/voices?language=${language}`, ttsVoicesResponseSchema);
}

/**
 * The signed-in account as the API holds it now. Read rather than taken from the
 * stored session, because a choice made on web since sign-in (the interface
 * language, the photo) lives here and not in the session this phone saved.
 */
export function getMe() {
  return api.apiFetch('/auth/me', userSchema);
}

/**
 * Changes the caller's own settings: today, the interface language. Names no user
 * id; which row changes is decided by the verified token.
 */
export function updateMe(body: UpdateMeRequest) {
  return api.apiFetch('/auth/me', userSchema, { method: 'PATCH', body: JSON.stringify(body) });
}

/** Sets the profile photo: a square image as raw base64. 400 too large, 409 storage off. */
export function uploadAvatar(body: UploadAvatarRequest) {
  return api.apiFetch('/auth/me/avatar', userSchema, { method: 'PUT', body: JSON.stringify(body) });
}

/** Removes the profile photo. */
export function deleteAvatar() {
  return api.apiFetch('/auth/me/avatar', userSchema, { method: 'DELETE' });
}

/** The caller's credit balance, plan and whether this account may check out. */
export function getCreditBalance() {
  return api.apiFetch('/billing/me', creditBalanceSchema);
}

/**
 * The newest page of the caller's credit usage. Read entry by entry, so a usage
 * kind a later API adds drops that row instead of failing the whole list.
 */
export function listCreditUsage(cursor?: string) {
  const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
  return api.apiFetch(`/billing/usage${query}`, creditUsageListReadSchema);
}

/** What can be bought: the plans and top-up packs, each with its prices and rails. */
export function listPlans() {
  return api.apiFetch('/billing/plans', planListResponseSchema);
}

/**
 * Opens a checkout. Polar answers with a hosted page to open; SePay with a VietQR
 * order to show and watch. 403 `CHECKOUT_NOT_OPEN` while purchases are closed.
 */
export function createCheckout(body: CreateCheckoutRequest) {
  return api.apiFetch('/billing/checkout', checkoutResponseSchema, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

/** One VietQR order's status, polled while its code is on screen. */
export function getCheckoutOrder(orderId: string) {
  return api.apiFetch(`/billing/orders/${encodeURIComponent(orderId)}`, checkoutOrderSchema);
}

/** A one-time link to Polar's portal, where a card subscription is managed. */
export function getBillingPortal() {
  return api.apiFetch('/billing/portal', billingPortalResponseSchema);
}

/** The account's preferences document; defaults while nothing is stored yet. */
export function getPreferences() {
  return api.apiFetch('/me/preferences', preferencesReadResponseSchema);
}

/** Merges `patch` into the stored document and returns the whole result. */
export function updatePreferences(patch: UserPreferencesPatch) {
  const body: UpdatePreferencesRequest = { preferences: patch };
  return api.apiFetch('/me/preferences', preferencesReadResponseSchema, {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
}

/** Deletes the stored document and returns the defaults: "Reset to defaults". */
export function resetPreferences() {
  return api.apiFetch('/me/preferences', preferencesReadResponseSchema, { method: 'DELETE' });
}

// ─── Glossaries ──────────────────────────────────────────────────────────────

/**
 * A library route in the caller's personal scope, or under one team, as web builds it.
 * Every glossary call takes a last optional `teamId`; left out, it is the personal route.
 */
function libraryPath(teamId: string | undefined, rest: string): string {
  return teamId ? `/teams/${encodeURIComponent(teamId)}${rest}` : rest;
}

/** The glossaries of the caller, or of a team, newest first. */
export function listGlossaries(teamId?: string) {
  return api.apiFetch(libraryPath(teamId, '/glossaries'), glossaryListResponseSchema);
}

/** Creates or replaces one glossary's name and source language. 409 at the ceiling. */
export function saveGlossary(glossaryId: string, body: SaveGlossaryRequest, teamId?: string) {
  return api.apiFetch(
    libraryPath(teamId, `/glossaries/${encodeURIComponent(glossaryId)}`),
    z.object({ glossary: glossarySchema }),
    { method: 'PUT', body: JSON.stringify(body) },
  );
}

/** Turns "use when translating" on or off. */
export function patchGlossary(glossaryId: string, body: PatchGlossaryRequest, teamId?: string) {
  return api.apiFetch(
    libraryPath(teamId, `/glossaries/${encodeURIComponent(glossaryId)}`),
    z.object({ glossary: glossarySchema }),
    { method: 'PATCH', body: JSON.stringify(body) },
  );
}

/** Deletes a glossary and every term in it. Idempotent (204). */
export function deleteGlossary(glossaryId: string, teamId?: string) {
  return api.apiFetch(
    libraryPath(teamId, `/glossaries/${encodeURIComponent(glossaryId)}`),
    z.undefined(),
    { method: 'DELETE' },
  );
}

/** The terms in a glossary; empty when it does not exist. */
export function listGlossaryItems(glossaryId: string, teamId?: string) {
  return api.apiFetch(
    libraryPath(teamId, `/glossaries/${encodeURIComponent(glossaryId)}/items`),
    glossaryItemListResponseSchema,
  );
}

/** Adds a term. The body's `clientId` makes a retry land once. */
export function addGlossaryItem(
  glossaryId: string,
  body: SaveGlossaryItemRequest,
  teamId?: string,
) {
  return api.apiFetch(
    libraryPath(teamId, `/glossaries/${encodeURIComponent(glossaryId)}/items`),
    z.object({ item: glossaryItemSchema }),
    { method: 'POST', body: JSON.stringify(body) },
  );
}

/** Deletes one term. Idempotent (204). */
export function deleteGlossaryItem(glossaryId: string, itemId: string, teamId?: string) {
  return api.apiFetch(
    libraryPath(
      teamId,
      `/glossaries/${encodeURIComponent(glossaryId)}/items/${encodeURIComponent(itemId)}`,
    ),
    z.undefined(),
    { method: 'DELETE' },
  );
}

// ─── AI Contexts ─────────────────────────────────────────────────────────────

/**
 * The saved AI Contexts of the caller, or of a team, newest first. Read entry by
 * entry, as web reads them: one entry this build cannot parse costs that entry only.
 */
export function listTranslationContexts(teamId?: string) {
  return api.apiFetch(
    libraryPath(teamId, '/translation-contexts'),
    readableTranslationContextListSchema,
  );
}

/** Every AI Context the caller may use when translating: their own and their teams'. */
export function listAvailableTranslationContexts() {
  return api.apiFetch(
    '/translation-contexts/available',
    readableAvailableTranslationContextsSchema,
  );
}

/** Creates or replaces one AI Context. 409 at the ceiling for a new one. */
export function saveTranslationContext(
  contextId: string,
  body: SaveTranslationContextRequest,
  teamId?: string,
) {
  return api.apiFetch(
    libraryPath(teamId, `/translation-contexts/${encodeURIComponent(contextId)}`),
    z.object({ context: translationContextSchema }),
    { method: 'PUT', body: JSON.stringify(body) },
  );
}

/** Deletes one AI Context. Idempotent (204). */
export function deleteTranslationContext(contextId: string, teamId?: string) {
  return api.apiFetch(
    libraryPath(teamId, `/translation-contexts/${encodeURIComponent(contextId)}`),
    z.undefined(),
    { method: 'DELETE' },
  );
}
