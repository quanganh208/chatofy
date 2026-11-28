/** The reading size this phone last used, kept beside the remembered theme. */

import * as SecureStore from 'expo-secure-store';
import { parseReadingSize, type ReadingSize } from './reading-size';

const KEY = 'chatofy.readingSize';

export function readReadingSize(): ReadingSize {
  try {
    return parseReadingSize(SecureStore.getItem(KEY));
  } catch {
    return 'regular';
  }
}

export function rememberReadingSize(size: ReadingSize): void {
  try {
    SecureStore.setItem(KEY, size);
  } catch {
    // Only the next visit's size depends on it.
  }
}
