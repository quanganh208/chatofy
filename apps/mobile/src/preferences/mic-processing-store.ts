/**
 * The microphone chain this phone opens with. It describes this device's hardware
 * and OS, so it stays on the device rather than following the account.
 */

import * as SecureStore from 'expo-secure-store';
import { DEFAULT_MIC_PROCESSING, type MicProcessing } from '@chatofy/types';
import { parseTranslateSettings } from '../translate/translate-settings';

const KEY = 'chatofy.translate.mic';

const DEFAULTS: MicProcessing = { ...DEFAULT_MIC_PROCESSING };

export async function loadMicProcessing(): Promise<MicProcessing> {
  try {
    const own = await SecureStore.getItemAsync(KEY);
    if (own) return parseTranslateSettings({ micProcessing: JSON.parse(own) }).micProcessing;
    return DEFAULTS;
  } catch {
    // An unreadable value is a first launch, not a crash.
    return DEFAULTS;
  }
}

export async function saveMicProcessing(mic: MicProcessing): Promise<void> {
  try {
    await SecureStore.setItemAsync(KEY, JSON.stringify(mic));
  } catch {
    // Losing a preference must never interrupt a conversation.
  }
}
