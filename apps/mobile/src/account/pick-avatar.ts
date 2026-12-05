/**
 * A new profile photo from the phone's library, as the API wants it: a square, 128px
 * on a side (web's `AVATAR_EDGE_PX`), WebP, raw base64 with no `data:` prefix.
 *
 * The picker and the image manipulator are native modules a development client built
 * before them lacks, so both are required at the moment of use, and their absence is
 * reported as `unavailable` rather than crashing the screen that imports this.
 */

import { optionalNative } from '@/native/optional-native';
import { coverCrop } from './cover-crop';

const AVATAR_EDGE_PX = 128;

export type PickAvatarResult =
  | { kind: 'picked'; image: string }
  | { kind: 'cancelled' }
  | { kind: 'unavailable' }
  /** The library handed back something that is not a still image (a video, say). */
  | { kind: 'notAnImage' }
  | { kind: 'failed' };

type Picker = typeof import('expo-image-picker');
type Manipulator = typeof import('expo-image-manipulator');

function load(): { picker: Picker; manipulator: Manipulator } | null {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const picker = optionalNative<Picker>('ExponentImagePicker', () => require('expo-image-picker'));
  const manipulator = optionalNative<Manipulator>('ExpoImageManipulator', () =>
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require('expo-image-manipulator'),
  );
  return picker && manipulator ? { picker, manipulator } : null;
}

export async function pickAvatar(): Promise<PickAvatarResult> {
  const native = load();
  if (!native) return { kind: 'unavailable' };
  const { picker, manipulator } = native;

  let asset;
  try {
    const result = await picker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 1,
    });
    if (result.canceled || !result.assets[0]) return { kind: 'cancelled' };
    asset = result.assets[0];
  } catch {
    return { kind: 'unavailable' };
  }
  if (
    (asset.type && asset.type !== 'image') ||
    (asset.mimeType && !asset.mimeType.startsWith('image/'))
  ) {
    return { kind: 'notAnImage' };
  }

  try {
    // The picker's square edit is a request, not a promise on every platform.
    const { sx, sy, sw, sh } = coverCrop(asset.width, asset.height);
    const out = await manipulator.manipulateAsync(
      asset.uri,
      [
        { crop: { originX: sx, originY: sy, width: sw, height: sh } },
        { resize: { width: AVATAR_EDGE_PX, height: AVATAR_EDGE_PX } },
      ],
      { format: manipulator.SaveFormat.WEBP, compress: 0.85, base64: true },
    );
    return out.base64 ? { kind: 'picked', image: out.base64 } : { kind: 'failed' };
  } catch {
    return { kind: 'failed' };
  }
}
