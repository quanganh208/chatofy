/**
 * The shapes a translate conversation hands the screen: which conversation is on
 * screen, how the server answered the mode it was asked for, and what went wrong.
 */

import type { MessageKey } from '@chatofy/i18n';
import type { SessionLanguageMode, SessionLanguagePair } from '@chatofy/types';
import type { CreditMessage } from '../billing/credit-amount.ts';

/**
 * What went wrong, as a catalogue key: never the session's own message, which is
 * English for logs. `notice` marks something to tell the reader that is not a
 * failure: the conversation is still running (a low credit balance).
 */
export interface TranslateError {
  key: MessageKey;
  amount?: CreditMessage;
  notice?: boolean;
}

/** Which conversation is on screen: stamped once at start, read by the save. */
export interface ConversationIdentity {
  id: string;
  startedAt: string;
  pair: SessionLanguagePair;
  /** What was ASKED for; the server's answer is `languageMode`. */
  askedTwoWay: boolean;
}

export interface LanguageModeAnswer {
  mode: SessionLanguageMode;
  reason?: string;
}
