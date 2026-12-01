/**
 * How many guesses a live turn may make, and the key its translations are
 * budgeted under. Gathered here because these are spend decisions rather than
 * mechanics.
 *
 * No model ids live here. The translation host picks its own model from its row
 * in the provider table (`register-default-providers.ts`); a model list chosen
 * here would only be intersected away by a host that does not serve it.
 */

/**
 * Guesses one turn may spend.
 *
 * Each is a translation request against the per-user budget, so this is a
 * spend limit, not a correctness one. Four covers a sentence with three
 * internal pauses, which is already a long conversational turn; past that the
 * turn keeps working and simply stops guessing, falling back to translating
 * once at the end.
 */
export const MAX_SPECULATIONS_PER_TURN = 4;

/**
 * The `TranslationBudget` key every translation of a turn is counted under —
 * live preview, guesses, finals, block retranslation and loanword respelling
 * alike. One key on purpose: they all reach the same host and model, so they
 * share one ceiling. Polishes are counted apart, under their own keys.
 */
export const TRANSLATION_BUDGET_KEY = 'translation';
