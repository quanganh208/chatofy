/**
 * Whether the app is in the foreground, as state. Only `background` counts as away,
 * as in the call hook: iOS reports `inactive` for a permission alert, Control Center,
 * the notification shade and the app switcher, and dropping the microphone for those
 * would churn it (and fight the very permission alert that opening it raised).
 */

import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

export function useAppInForeground(): boolean {
  const [foreground, setForeground] = useState(AppState.currentState !== 'background');
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) =>
      setForeground(state !== 'background'),
    );
    return () => sub.remove();
  }, []);
  return foreground;
}
