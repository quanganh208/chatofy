/**
 * The names exported files are saved under — web's rule, so a conversation exported
 * on a phone and on web lands as the same file name.
 */

import type { ConversationSummary } from '@chatofy/types';

/** Long enough to tell titles apart, short enough for any file system's limit. */
const SLUG_MAX_CHARS = 60;

/**
 * A title as an ASCII, kebab-case stem: "Đặt bàn nhà hàng" → "dat-ban-nha-hang".
 * Nothing left (untitled, or another script) falls back to `conversation`.
 */
export function slugify(title: string | null): string {
  const slug = (title ?? '')
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, SLUG_MAX_CHARS)
    .replace(/-+$/, '');
  return slug || 'conversation';
}

/** The local calendar day a conversation started on, as `YYYY-MM-DD`. */
function startDay(startedAt: string): string {
  const date = new Date(startedAt);
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** `slug(title)-YYYY-MM-DD`, the name every download of one conversation shares. */
export function exportStem(conversation: Pick<ConversationSummary, 'title' | 'startedAt'>): string {
  return `${slugify(conversation.title)}-${startDay(conversation.startedAt)}`;
}

/** `slug(title)-YYYY-MM-DD.ext`. */
export function exportFilename(
  conversation: Pick<ConversationSummary, 'title' | 'startedAt'>,
  extension: string,
): string {
  return `${exportStem(conversation)}.${extension}`;
}

/**
 * The extension a stored recording is saved under, from the type the API answered
 * with: WebM from Chromium and Firefox, MP4/AAC from Safari, Ogg/Opus otherwise.
 */
export function recordingExtension(type: string): 'webm' | 'ogg' | 'm4a' {
  const mime = type.toLowerCase();
  if (mime.includes('ogg')) return 'ogg';
  if (mime.includes('mp4') || mime.includes('aac') || mime.includes('m4a')) return 'm4a';
  return 'webm';
}
