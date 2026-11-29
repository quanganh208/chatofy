/**
 * A release's notes as blocks the update page can draw as plain text.
 *
 * The notes are the GitHub release body: markdown, written by whoever cut the
 * release. They are never handed to the DOM as HTML. This reads only the shape a
 * reader needs — headings, list items, paragraphs — and strips inline markup
 * (`**bold**`, `` `code` ``, `[text](url)`) down to its words, so what reaches
 * React is a list of strings it escapes like any other text. A tag written into
 * the notes shows as the characters it is made of, which is the safe failure.
 *
 * Links are reduced to their text on purpose: a link out of the update page is a
 * way off it mid-install, and the release page is already one click away.
 */

export type ReleaseNoteBlock =
  | { kind: 'heading'; text: string }
  | { kind: 'item'; text: string }
  | { kind: 'paragraph'; text: string };

/** Inline markdown reduced to its words. */
export function plainInline(text: string): string {
  return (
    text
      // Images before links: `![alt](src)` is a link with a bang.
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/(\*\*|__)(.+?)\1/g, '$2')
      // `*italic*` only with asterisks: an underscore is as likely a snake_case name.
      .replace(/(^|\s)\*([^*\s][^*]*?)\*(?=\s|[.,;:!?)]|$)/g, '$1$2')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

const HEADING = /^#{1,6}(?:\s+(.*))?$/;
const ITEM = /^(?:[-*+]|\d{1,3}[.)])(?:\s+(.*))?$/;
const RULE = /^(?:-{3,}|\*{3,}|_{3,})$/;

/**
 * The blocks in `notes`, in order. Consecutive plain lines join into one
 * paragraph, as markdown reads them; a blank line, a heading or an item ends it.
 * Lines that carry nothing once their markup is gone (a rule, an empty bullet)
 * are dropped.
 */
export function releaseNoteBlocks(notes: string): ReleaseNoteBlock[] {
  const blocks: ReleaseNoteBlock[] = [];
  let paragraph: string[] = [];
  const flush = () => {
    const text = plainInline(paragraph.join(' '));
    if (text) blocks.push({ kind: 'paragraph', text });
    paragraph = [];
  };
  for (const raw of notes.split(/\r\n?|\n/)) {
    const line = raw.trim();
    const heading = HEADING.exec(line);
    const item = ITEM.exec(line);
    if (line === '' || RULE.test(line)) {
      flush();
    } else if (heading || item) {
      flush();
      const text = plainInline((heading ?? item)![1] ?? '');
      if (text) blocks.push({ kind: heading ? 'heading' : 'item', text });
    } else {
      paragraph.push(line.replace(/^>\s?/, ''));
    }
  }
  flush();
  return blocks;
}
