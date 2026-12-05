/**
 * `PUT /conversations/:id/audio`: the conversation's recording, raw bytes rather than
 * JSON, as web sends it. Streamed from the file on disk by the native uploader, so a
 * long recording is never held in JavaScript memory.
 *
 * The API stores `audio/webm` or `audio/mp4`, decided by sniffing the bytes; the phone
 * records M4A, which is the latter. A refusal is thrown as `ApiClientError` with its
 * status, so the caller classifies it the way every other API failure is classified.
 */

import { File, UploadType } from 'expo-file-system';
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

export async function uploadConversationAudio(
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
