import type { LanguageCode } from '@chatofy/types';

/**
 * A value per target language, for whatever the pipeline produced against
 * that target — a translation, a rendered clause, and so on. Any subset of
 * the conversation's languages may be present, mirroring the wire shape
 * `@chatofy/types` already defines for a stored segment
 * (`translationMapSchema`).
 */
export type TranslationMap = Partial<Record<LanguageCode, string>>;
