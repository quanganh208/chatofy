import { describe, expect, it } from 'vitest';
import { plainInline, releaseNoteBlocks } from './update-release-notes';

describe('release notes as text blocks', () => {
  it('reads headings, items and paragraphs, joining wrapped lines', () => {
    expect(
      releaseNoteBlocks(
        '## What’s new\n\n- Faster start\n* Fewer **dropped** words\n1. Works on `Zoom`\n\nA paragraph\nthat wraps.\n\n---\n',
      ),
    ).toEqual([
      { kind: 'heading', text: 'What’s new' },
      { kind: 'item', text: 'Faster start' },
      { kind: 'item', text: 'Fewer dropped words' },
      { kind: 'item', text: 'Works on Zoom' },
      { kind: 'paragraph', text: 'A paragraph that wraps.' },
    ]);
  });

  it('reduces links and images to their words', () => {
    expect(plainInline('See [the release](https://x.example) ![shot](a.png)')).toBe(
      'See the release shot',
    );
  });

  it('keeps snake_case names and lone asterisks as written', () => {
    expect(plainInline('build_files.json and 2 * 3')).toBe('build_files.json and 2 * 3');
    expect(plainInline('an *emphasised* word')).toBe('an emphasised word');
  });

  it('leaves markup it does not read as characters, never as HTML', () => {
    expect(releaseNoteBlocks('<script>alert(1)</script>')).toEqual([
      { kind: 'paragraph', text: '<script>alert(1)</script>' },
    ]);
  });

  it('drops lines that carry nothing once their markup is gone', () => {
    expect(releaseNoteBlocks('- \n#  \n***\n\n')).toEqual([]);
  });
});
