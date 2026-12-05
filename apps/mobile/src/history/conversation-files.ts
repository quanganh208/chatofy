/**
 * Files a conversation leaves the phone as — a transcript, subtitles, its recording —
 * written to the app's cache and handed to the system share sheet, which is where a
 * phone saves a file: to Files, Drive, a chat. Web's browser download, in the
 * phone's shape.
 *
 * Each export is written into a folder of its own, so two exports of the same name
 * never overwrite each other. The folder outlives its share sheet — on Android the
 * sheet returns while the chosen app (Drive, a chat) may still be reading the file —
 * and is cleared when the next export starts, or when the library opens
 * (`clearExports`), which also clears folders a killed app left.
 *
 * The recording is also what the detail screen plays, so it is fetched once per
 * conversation into the cache and both uses read that copy. It is written under a
 * unique `.part` name and moved into place only once complete, so a fetch cut short
 * — an error, or the app killed mid-write — never leaves a file that looks whole.
 * Callers asking for the same recording at once share one fetch; it is aborted, and
 * writes nothing, once every caller has left or the conversation was deleted.
 *
 * `expo-file-system` and `expo-sharing` are loaded through `optionalNative`: a
 * development client built before they were added still starts, and an export from
 * it fails with the screen's own message instead of crashing the app.
 */

import { fetchConversationAudio } from '@/clients/conversation-audio-client';
import { optionalNative } from '@/native/optional-native';
import { recordingExtension } from './conversation-export-filename';
import { abortError, createSharedTasks } from './shared-task';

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

/** Deletes a file or folder if it is there; a failure leaves it for the system to clear. */
function remove(target: { exists: boolean; delete: () => void }): void {
  try {
    if (target.exists) target.delete();
  } catch {
    // Left behind in the cache, under a name nothing reads.
  }
}

/**
 * Deletes every export folder but `keep`. Each export starts with this, and the
 * library calls it once on opening: the previous share has finished by then.
 */
export function clearExports(keep?: string): void {
  if (!fileSystem) return;
  try {
    const exports = new fileSystem.Directory(fileSystem.Paths.cache, 'exports');
    if (!exports.exists) return;
    for (const entry of exports.list()) {
      if (entry.name !== keep) remove(entry);
    }
  } catch {
    // Listing failed: the next export or opening tries again.
  }
}

/**
 * Gives `write` a fresh folder under `cache/exports` and shares the file it returns.
 * The folder stays after the sheet returns (see the module note); it is deleted at
 * once only if the export never reached the sheet. `signal` cancels before the sheet
 * opens: a screen left meanwhile shows nothing.
 */
async function shareFromExportFolder(
  write: (folder: InstanceType<FileSystem['Directory']>) => Promise<string>,
  options: { dialogTitle: string; mimeType: string },
  signal?: AbortSignal,
): Promise<void> {
  const { fs, share } = modules();
  const name = globalThis.crypto.randomUUID();
  clearExports(name);
  const folder = new fs.Directory(fs.Paths.cache, 'exports', name);
  let uri: string;
  try {
    folder.create({ intermediates: true, idempotent: true });
    uri = await write(folder);
    if (signal?.aborted) throw abortError();
  } catch (error) {
    remove(folder);
    throw error;
  }
  await share.shareAsync(uri, { mimeType: options.mimeType, dialogTitle: options.dialogTitle });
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
  const { fs } = modules();
  await shareFromExportFolder(
    async (folder) => {
      const file = new fs.File(folder, filename);
      file.create({ overwrite: true });
      await file.write(options.bom ? `${BYTE_ORDER_MARK}${text}` : text);
      return file.uri;
    },
    { dialogTitle: options.dialogTitle, mimeType: MIME[extensionOf(filename)] ?? 'text/plain' },
  );
}

interface CachedRecording {
  uri: string;
  extension: string;
}

/** Fetches in flight, by conversation: a second caller waits on the first. */
const fetches = createSharedTasks<CachedRecording>();

async function fetchIntoCache(
  fs: FileSystem,
  conversationId: string,
  signal: AbortSignal,
): Promise<CachedRecording> {
  const stem = encodeURIComponent(conversationId);
  const folder = new fs.Directory(fs.Paths.cache, 'recordings');
  folder.create({ intermediates: true, idempotent: true });
  // Parts of this recording a run did not finish: an earlier app run killed mid-write,
  // or a fetch aborted when its last caller left that may still be unwinding. Sweeping
  // the latter is fine — it checks its signal before `move` and removes its own part.
  for (const entry of folder.list()) {
    if (entry.name.startsWith(`${stem}.`) && entry.name.endsWith('.part')) remove(entry);
  }
  const audio = await fetchConversationAudio(conversationId, signal);
  if (signal.aborted) throw abortError();
  const extension = recordingExtension(audio.contentType);
  const part = new fs.File(folder, `${stem}.${globalThis.crypto.randomUUID()}.part`);
  try {
    part.create({ overwrite: true });
    await part.write(audio.bytes);
    const final = new fs.File(folder, `${stem}.${extension}`);
    // Left or deleted while the bytes were written: nothing of it may stay.
    if (signal.aborted) throw abortError();
    await part.move(final, { overwrite: true });
    if (signal.aborted) {
      remove(final);
      throw abortError();
    }
    return { uri: final.uri, extension };
  } catch (error) {
    remove(part);
    throw error;
  }
}

/**
 * The recording of `conversationId` in the cache, fetched on first use. Its
 * extension comes from the type the API answered with; a copy already fetched under
 * any known extension is reused. `signal` stops this caller waiting; the fetch stops
 * (writing nothing) once no caller is left waiting on it.
 */
export function cachedRecording(
  conversationId: string,
  signal?: AbortSignal,
): Promise<CachedRecording> {
  let fs: FileSystem;
  try {
    fs = modules().fs;
  } catch (error) {
    return Promise.reject(error);
  }
  const stem = encodeURIComponent(conversationId);
  for (const extension of RECORDING_EXTENSIONS) {
    const held = new fs.File(fs.Paths.cache, 'recordings', `${stem}.${extension}`);
    if (held.exists && (held.size ?? 0) > 0) return Promise.resolve({ uri: held.uri, extension });
  }
  return fetches.join(
    conversationId,
    (shared) => fetchIntoCache(fs, conversationId, shared),
    signal,
  );
}

/**
 * Removes a conversation's cached recording: it was deleted, so nothing may play it,
 * or the player could not open it, so the next try fetches it afresh.
 */
export function forgetRecording(conversationId: string): void {
  // A fetch still running would otherwise move the recording back in afterwards.
  fetches.cancel(conversationId);
  if (!fileSystem) return;
  const stem = encodeURIComponent(conversationId);
  for (const extension of RECORDING_EXTENSIONS) {
    remove(new fileSystem.File(fileSystem.Paths.cache, 'recordings', `${stem}.${extension}`));
  }
}

/**
 * Shares the recording under the name web downloads it as, `stem.ext`. The cached
 * copy is named by id, so it is copied to that name first; the cached recording
 * stays for playback.
 */
export async function shareRecording(
  conversationId: string,
  stem: string,
  dialogTitle: string,
  signal?: AbortSignal,
): Promise<void> {
  const { fs } = modules();
  const cached = await cachedRecording(conversationId, signal);
  await shareFromExportFolder(
    async (folder) => {
      const named = new fs.File(folder, `${stem}.${cached.extension}`);
      await new fs.File(cached.uri).copy(named);
      return named.uri;
    },
    { dialogTitle, mimeType: MIME[cached.extension] ?? 'audio/webm' },
    signal,
  );
}
