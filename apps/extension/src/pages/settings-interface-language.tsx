import { LOCALES, asLocale, type Locale, type MessageKey } from '@chatofy/i18n';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@chatofy/ui/react';
import { t } from '../i18n';
import { SettingsRow } from './settings-group';
import { useAccountLocale } from './use-account-locale';

/**
 * Each language by its own name, the way web's switcher lists them: a reader who
 * landed in a language they cannot read still finds theirs.
 */
const LANGUAGE_NAME: Record<Locale, MessageKey> = {
  en: 'common.language.english',
  vi: 'common.language.vietnamese',
  zh: 'common.language.chinese',
};

const FAILED_ID = 'interface-language-failed';

/**
 * Which language the extension speaks: the account's, so it is the same choice
 * web's switcher makes. Signed out there is no account to write to, so the row
 * shows the browser's language, disabled, and says how to choose one.
 *
 * An outline Select, never a filled control: Appearance spends no accent.
 */
export function InterfaceLanguageRow() {
  const language = useAccountLocale();

  const note = !language.signedIn ? (
    t('extension.settings.interfaceLanguageBrowser')
  ) : language.failed ? (
    <span id={FAILED_ID} role="alert" className="text-destructive">
      {t('extension.settings.interfaceLanguageFailed')}
    </span>
  ) : (
    t('extension.settings.interfaceLanguageAccount')
  );

  return (
    <SettingsRow label={t('extension.settings.interfaceLanguage')} note={note} htmlFor="locale">
      <Select
        value={language.value}
        disabled={!language.canChoose}
        onValueChange={(value) => {
          const next = asLocale(value);
          if (next) language.choose(next);
        }}
      >
        <SelectTrigger
          id="locale"
          className="w-44"
          aria-describedby={language.signedIn && language.failed ? FAILED_ID : undefined}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {LOCALES.map((option) => (
            <SelectItem key={option} value={option} lang={option}>
              {t(LANGUAGE_NAME[option])}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </SettingsRow>
  );
}
