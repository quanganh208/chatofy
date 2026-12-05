/**
 * `PUT /conversations/:id/audio`: the conversation's recording, raw bytes rather than
 * JSON, as web sends it. Streamed from the file on disk by the native uploader, so a
 * long recording is never held in JavaScript memory.
 *
 * The API stores `audio/webm` or `audio/mp4`, decided by sniffing the bytes; the phone
 * records M4A, which is the latter. A refusal is thrown as `ApiClientError` with its
 * status, so the caller classifies it the way every other API failure is classified.
 */

import { Directory, File, Paths, UploadType } from 'expo-file-system';
import { ApiClientError } from '@chatofy/api-client';
import { HISTORY_LIMITS } from '@chatofy/types';
import { authClient } from '@/clients/auth-client';
import { API_BASE_URL } from '@/config/api-base-url';
import type { ConversationRecording } from './recording-audio-capture';

/** Thrown before any request when the file is over the API's ceiling; never retried. */
export const TOO_LARGE_STATUS = 413;

function refusal(status: number, message: string): ApiClientError {
  return new ApiClientError({ code: 'audio_upload_refused', message } as never, status);
}

/**
 * Recordings being uploaded now, by file name (the recorder's uri and the cache
 * listing's may spell the directory differently). An upload outlives the screen that
 * started it, so a screen mounted meanwhile must not sweep its file away.
 */
const uploading = new Set<string>();
const fileNameOf = (uri: string): string => uri.slice(uri.lastIndexOf('/') + 1);

export async function uploadConversationAudio(
  conversationId: string,
  recording: ConversationRecording,
  offsetMs: number,
): Promise<void> {
  const name = fileNameOf(recording.uri);
  uploading.add(name);
  try {
    await send(conversationId, recording, offsetMs);
  } finally {
    uploading.delete(name);
  }
}

async function send(
  conversationId: string,
  recording: ConversationRecording,
  offsetMs: number,
): Promise<void> {
  const file = new File(recording.uri);
  if (!file.exists) throw refusal(404, 'recording file is gone');
  if ((file.size ?? 0) > HISTORY_LIMITS.MAX_CONVERSATION_AUDIO_BYTES) {
    throw refusal(TOO_LARGE_STATUS, 'recording over the stored ceiling');
  }
  const query = new URLSearchParams({
    offsetMs: String(Math.max(0, Math.round(offsetMs))),
    durationMs: String(Math.max(0, Math.round(recording.durationMs))),
  });
  const token = await authClient.getAccessToken();
  const result = await file.upload(
    `${API_BASE_URL}/conversations/${encodeURIComponent(conversationId)}/audio?${query}`,
    {
      httpMethod: 'PUT',
      uploadType: UploadType.BINARY_CONTENT,
      mimeType: 'audio/mp4',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'audio/mp4' },
    },
  );
  if (result.status < 200 || result.status >= 300) {
    throw refusal(result.status, `recording upload answered ${result.status}`);
  }
}

/** Removes a recording from the phone once it is stored or can never be. */
export function discardRecording(recording: ConversationRecording): void {
  try {
    const file = new File(recording.uri);
    if (file.exists) file.delete();
  } catch (err) {
    console.log(`[translate] recording not removed: ${String(err)}`);
  }
}

/** A recording this screen names: `conversation-<uuid>.m4a`. */
const RECORDING_NAME = /^conversation-[0-9a-f-]+\.m4a$/i;
/** The recorder may file under a folder of its own inside the cache. */
const SWEEP_DEPTH = 2;

function sweep(directory: Directory, depth: number): void {
  for (const entry of directory.list()) {
    if (entry instanceof Directory) {
      if (depth > 1) sweep(entry, depth - 1);
    } else if (RECORDING_NAME.test(entry.name) && !uploading.has(entry.name)) {
      entry.delete();
    }
  }
}

/**
 * Removes recordings an earlier run left in the cache — the app killed before an
 * upload, a screen closed mid-save. Run as the screen mounts, when no recording of
 * its own exists yet. Each can be as large as the stored ceiling, and nothing else
 * ever clears them.
 */
export function sweepRecordings(): void {
  try {
    sweep(Paths.cache, SWEEP_DEPTH);
  } catch (err) {
    console.log(`[translate] recordings not swept: ${String(err)}`);
  }
}
