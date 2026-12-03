/**
 * Takes the tab bar away while `active`, and gives it back after.
 *
 * Web's `useImmersiveChrome(true)` hides its tab bar while a conversation runs and
 * in a meeting room; this is the same rule on the phone, where the bar would
 * otherwise sit under the microphone button or over the video.
 *
 * The screen only says which tab it hides the bar on; the tab layout draws the bar
 * from that and from the current theme. A screen writing the bar's style itself
 * would leave a theme-coloured override behind on its tab after it unmounts, and the
 * bar would keep that theme's colours when the reader switched theme later.
 */

import { createContext, use, useCallback, useEffect, useMemo, useState } from 'react';

interface ImmersiveChrome {
  /** Tab route names whose bar is hidden while one of their screens asks. */
  hidden: ReadonlySet<string>;
  setHidden: (tab: string, hide: boolean) => void;
}

export const ImmersiveChromeContext = createContext<ImmersiveChrome | null>(null);

/** The tab layout's side: which tabs hide their bar, and the setter screens call. */
export function useImmersiveChromeState(): ImmersiveChrome {
  const [hiddenTabs, setHiddenTabs] = useState<ReadonlySet<string>>(() => new Set());
  const setHidden = useCallback((tab: string, hide: boolean) => {
    setHiddenTabs((current) => {
      if (current.has(tab) === hide) return current;
      const next = new Set(current);
      if (hide) next.add(tab);
      else next.delete(tab);
      return next;
    });
  }, []);
  return useMemo(() => ({ hidden: hiddenTabs, setHidden }), [hiddenTabs, setHidden]);
}

/** Hides the bar on `tab` (its route name in the tab layout) while `active`. */
export function useImmersiveChrome(tab: string, active: boolean): void {
  const chrome = use(ImmersiveChromeContext);
  const setHidden = chrome?.setHidden;
  useEffect(() => {
    if (!active || !setHidden) return;
    setHidden(tab, true);
    return () => setHidden(tab, false);
  }, [tab, active, setHidden]);
}
