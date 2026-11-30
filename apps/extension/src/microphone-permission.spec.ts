import { afterEach, describe, expect, it } from 'vitest';
import { en, vi, zh, type Locale, type Messages } from '@chatofy/i18n';
import { applyLocale, locale as localeAtLoad } from './i18n';
import { microphoneBlockedMessage } from './microphone-permission';

/**
 * The refused-microphone message names both buttons that raise Chrome's prompt,
 * each quoted exactly as the reader sees it in that place.
 */

const startedIn = localeAtLoad;
afterEach(() => applyLocale(startedIn));

const EXPECTED: Record<Locale, string> = {
  en: 'Chrome hasn’t given Chatofy your microphone. Click “Allow” in the popup over your call tab, or “Allow microphone” in the extension’s settings under “Translation”.',
  vi: 'Chrome chưa cho Chatofy dùng micro. Bạn bấm “Cho phép” trong cửa sổ Chatofy khi đang ở thẻ cuộc gọi, hoặc bấm “Cho dùng micro” trong phần cài đặt của tiện ích, ở mục “Dịch” nhé.',
  zh: 'Chrome 还没允许 Chatofy 使用你的麦克风。请在通话标签页上的弹出窗口里点击“允许”，或在扩展程序的设置里打开“翻译”，点击“允许使用麦克风”。',
};

const DICTIONARIES: Record<Locale, Messages> = { en, vi, zh };

describe('microphoneBlockedMessage', () => {
  it.each(Object.keys(EXPECTED) as Locale[])('reads as written in %s', (next) => {
    applyLocale(next);
    expect(microphoneBlockedMessage()).toBe(EXPECTED[next]);
  });

  it.each(Object.keys(EXPECTED) as Locale[])(
    'quotes the popup button, the settings button and its section in %s',
    (next) => {
      applyLocale(next);
      const message = microphoneBlockedMessage();
      const words = DICTIONARIES[next];
      expect(message).toContain(`“${words['extension.popup.allowMicrophone']}”`);
      expect(message).toContain(`“${words['extension.settings.allowMicrophone']}”`);
      expect(message).toContain(`“${words['extension.options.translation']}”`);
      expect(message).not.toMatch(/\{\w+\}/);
    },
  );
});
