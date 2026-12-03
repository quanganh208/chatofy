import { useMemo } from 'react';
import { t } from '../../src/i18n';
import { releaseNoteBlocks, type ReleaseNoteBlock } from '../../src/update-release-notes';

/**
 * "What's new": the release's own notes, under the update's action.
 *
 * Text only. The notes come from whoever cut the release, so every line reaches
 * React as a string it escapes; nothing here sets HTML. Consecutive items are
 * grouped into one list so a screen reader announces how many there are.
 *
 * A region on the page ground under a hairline, not a card: it is read, not acted
 * on.
 */
export function UpdateReleaseNotes({ version, notes }: { version: string; notes: string }) {
  const groups = useMemo(() => groupItems(releaseNoteBlocks(notes)), [notes]);
  if (groups.length === 0) return null;
  return (
    <section
      id="whats-new"
      aria-labelledby="whats-new-title"
      className="border-hairline flex flex-col gap-3 border-t pt-6"
    >
      <h2 id="whats-new-title" className="text-body m-0 font-semibold">
        {t('extension.update.notesTitle', { version })}
      </h2>
      <div className="text-prose text-body flex flex-col gap-2">
        {groups.map((group, index) =>
          Array.isArray(group) ? (
            <ul key={index} className="m-0 flex list-disc flex-col gap-1 pl-5">
              {group.map((item, at) => (
                <li key={at} className="text-pretty">
                  {item}
                </li>
              ))}
            </ul>
          ) : group.kind === 'heading' ? (
            <p key={index} className="text-foreground m-0 font-medium">
              {group.text}
            </p>
          ) : (
            <p key={index} className="m-0 text-pretty">
              {group.text}
            </p>
          ),
        )}
      </div>
    </section>
  );
}

type Group = Exclude<ReleaseNoteBlock, { kind: 'item' }> | string[];

/** Runs of items become one list; headings and paragraphs stay as they are. */
function groupItems(blocks: ReleaseNoteBlock[]): Group[] {
  const groups: Group[] = [];
  for (const block of blocks) {
    const last = groups.at(-1);
    if (block.kind !== 'item') groups.push(block);
    else if (Array.isArray(last)) last.push(block.text);
    else groups.push([block.text]);
  }
  return groups;
}
