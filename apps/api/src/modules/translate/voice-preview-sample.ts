import type { LanguageTable } from '@chatofy/types';

/**
 * The sentence `POST /translate/voices/preview` speaks, one per language.
 *
 * Owned by the server, never sent by the caller: a preview route that took
 * text would be a free speech synthesizer for anything, and it is uncharged
 * only because it cannot be one. A `LanguageTable`, so a language added to the
 * registry stops this file compiling until someone writes its sentence —
 * rather than previewing in a language the reader did not pick.
 *
 * Spelled out with no digits: an engine's number verbalizer is a separate path
 * that a sample meant to show the VOICE should not depend on.
 */
export const VOICE_PREVIEW_SAMPLE: LanguageTable<string> = {
  vi: 'Xin chào, đây là giọng đọc bạn sẽ nghe trong cuộc gọi.',
  en: 'Hello, this is the voice you will hear during your call.',
  zh: '你好，这是你在通话中会听到的声音。',
};
