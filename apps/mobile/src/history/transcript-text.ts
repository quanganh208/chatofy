/**
 * A stored conversation as plain text, for the share sheet: the title, then each
 * turn as who spoke, what they said, and the translation behind an arrow — the same
 * shape as web's `.txt` download, read by whatever app the reader shares into.
 *
 * Pure: a title, turns and a translator in, a string out. Web's richer exports
 * (Markdown, subtitles) move to a shared package in the redesign's last phase.
 */

import type { Translate } from '@chatofy/i18n';
import type { DetailTurn } from './history-format';

export function transcriptText(title: string, turns: readonly DetailTurn[], t: Translate): string {
  const lines = [title, ''];
  for (const turn of turns) {
    // Web's fallback: Speaker A or B by side, so a two-way transcript keeps two voices.
    lines.push(
      turn.speakerLabel ??
        t(turn.speakerRole === 'speaker_a' ? 'web.history.speakerA' : 'web.history.speakerB'),
    );
    lines.push(turn.sourceText);
    // Every line of a translation carries the arrow, so a multi-line one still reads as
    // one rendering rather than as a translation followed by source text.
    for (const line of turn.translation.split('\n').filter((l) => l.trim().length > 0)) {
      lines.push(`→ ${line}`);
    }
    lines.push('');
  }
  return `${lines.join('\n').trimEnd()}\n`;
}
