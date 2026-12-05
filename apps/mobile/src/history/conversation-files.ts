/**
 * Files a conversation leaves the phone as — a transcript, subtitles, its recording —
 * written to the app's cache and handed to the system share sheet, which is where a
 * phone saves a file: to Files, Drive, a chat. Web's browser download, in the
 * phone's shape.
 *
 * The recording is also what the detail screen plays, so it is fetched once per
 * conversation into the cache and both uses read that copy.
 *
 * `expo-file-system` and `expo-sharing` are loaded through `optionalNative`: a
 * development client built before they were added still starts, and an export from
 * it fails with the screen's own message instead of crashing the app.
 */

import { fetchConversationAudio } from '@/clients/conversation-audio-client';
import { optionalNative } from '@/native/optional-native';
import { recordingExtension } from './conversation-export-filename';

/* eslint-disable @typescript-eslint/no-require-imports -- loaded only when the native half exists */
type FileSystem = typeof import('expo-file-system');
type Sharing = typeof import('expo-sharing');

const fileSystem = optionalNative<FileSystem>('FileSystem', () => require('expo-file-system'));
const sharing = optionalNative<Sharing>('ExpoSharing', () => require('expo-sharing'));
/* eslint-enable @typescript-eslint/no-require-imports */

/** Thrown when this build has no file system or share sheet to export with. */
export class FileExportUnavailableError extends Error {
  constructor() {
    super('This build cannot save files');
    this.name = 'FileExportUnavailableError';
  }
}

function modules(): { fs: FileSystem; share: Sharing } {
  if (!fileSystem || !sharing) throw new FileExportUnavailableError();
  return { fs: fileSystem, share: sharing };
}

const RECORDING_EXTENSIONS = ['webm', 'ogg', 'm4a'] as const;

/** U+FEFF, written as a code point so no editor or linter has to see it raw. */
const BYTE_ORDER_MARK = String.fromCharCode(0xfeff);

const MIME: Record<string, string> = {
  txt: 'text/plain',
  md: 'text/markdown',
  srt: 'application/x-subrip',
  webm: 'audio/webm',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
};

function extensionOf(filename: string): string {
  return filename.slice(filename.lastIndexOf('.') + 1).toLowerCase();
}

/**
 * Writes `text` as `filename` and opens the share sheet on it. `bom` prefixes the
 * UTF-8 byte-order mark, as web does for `.txt` and `.srt`, so Notepad and older
 * subtitle players read Vietnamese as UTF-8. Resolves once the sheet is dismissed.
 */
export async function shareTextFile(
  filename: string,
  text: string,
  options: { bom: boolean; dialogTitle: string },
): Promise<void> {
  const { fs, share } = modules();
  const file = new fs.File(fs.Paths.cache, 'exports', filename);
  file.create({ intermediates: true, overwrite: true });
  await file.write(options.bom ? `${BYTE_ORDER_MARK}${text}` : text);
  await share.shareAsync(file.uri, {
    mimeType: MIME[extensionOf(filename)] ?? 'text/plain',
    dialogTitle: options.dialogTitle,
  });
}

/**
 * The recording of `conversationId` in the cache, fetched on first use. Its
 * extension comes from the type the API answered with; a copy already fetched under
 * any known extension is reused.
 */
export async function cachedRecording(
  conversationId: string,
  signal?: AbortSignal,
): Promise<{ uri: string; extension: string }> {
  const { fs } = modules();
  const stem = encodeURIComponent(conversationId);
  for (const extension of RECORDING_EXTENSIONS) {
    const held = new fs.File(fs.Paths.cache, 'recordings', `${stem}.${extension}`);
    if (held.exists && (held.size ?? 0) > 0) return { uri: held.uri, extension };
  }
  const audio = await fetchConversationAudio(conversationId, signal);
  const extension = recordingExtension(audio.contentType);
  const file = new fs.File(fs.Paths.cache, 'recordings', `${stem}.${extension}`);
  file.create({ intermediates: true, overwrite: true });
  try {
    await file.write(audio.bytes);
  } catch (error) {
    // A half-written file would be "held" next time and never play.
    if (file.exists) file.delete();
    throw error;
  }
  return { uri: file.uri, extension };
}

/** Removes a conversation's cached recording: it was deleted, so nothing may play it. */
export function forgetRecording(conversationId: string): void {
  if (!fileSystem) return;
  const stem = encodeURIComponent(conversationId);
  for (const extension of RECORDING_EXTENSIONS) {
    try {
      const held = new fileSystem.File(
        fileSystem.Paths.cache,
        'recordings',
        `${stem}.${extension}`,
      );
      if (held.exists) held.delete();
    } catch {
      // The cache is the system's to clear; a copy left behind is never listed.
    }
  }
}

/**
 * Shares the recording under the name web downloads it as, `stem.ext`. The cached
 * copy is named by id, so it is copied to that name first.
 */
export async function shareRecording(
  conversationId: string,
  stem: string,
  dialogTitle: string,
): Promise<string> {
  const { fs, share } = modules();
  const cached = await cachedRecording(conversationId);
  const filename = `${stem}.${cached.extension}`;
  const exports = new fs.Directory(fs.Paths.cache, 'exports');
  exports.create({ intermediates: true, idempotent: true });
  const named = new fs.File(exports, filename);
  if (named.exists) named.delete();
  await new fs.File(cached.uri).copy(named);
  await share.shareAsync(named.uri, {
    mimeType: MIME[cached.extension] ?? 'audio/webm',
    dialogTitle,
  });
  return filename;
}
