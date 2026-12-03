/**
 * Minutes as plain text, for Copy and the share sheet: the title, then each group
 * under its heading — summary, key points, decisions, action items with owner and
 * due date — the order the minutes panel reads them in. Empty groups are left out,
 * except action items, which say there are none, as the panel does.
 */

import type { Translate } from '@chatofy/i18n';
import type { MinutesContent } from '@chatofy/types';

export function minutesText(title: string, minutes: MinutesContent, t: Translate): string {
  const blocks: string[] = [title, `${t('common.minutes.summary')}\n${minutes.summary}`];
  const bullets = (heading: string, items: string[]) =>
    items.length > 0 ? `${heading}\n${items.map((item) => `• ${item}`).join('\n')}` : null;
  const keyPoints = bullets(t('common.minutes.keyPoints'), minutes.keyPoints);
  const decisions = bullets(t('common.minutes.decisions'), minutes.decisions);
  if (keyPoints) blocks.push(keyPoints);
  if (decisions) blocks.push(decisions);
  const actions =
    minutes.actionItems.length === 0
      ? t('common.minutes.noActionItems')
      : minutes.actionItems
          .map((item) =>
            [
              `• ${item.description}`,
              item.owner ? `  ${t('common.minutes.owner')}: ${item.owner}` : null,
              item.dueDate ? `  ${t('common.minutes.due')}: ${item.dueDate}` : null,
            ]
              .filter(Boolean)
              .join('\n'),
          )
          .join('\n');
  blocks.push(`${t('common.minutes.actionItems')}\n${actions}`);
  return `${blocks.join('\n\n')}\n`;
}
