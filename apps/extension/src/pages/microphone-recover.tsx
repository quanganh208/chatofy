import { t } from '../i18n';

/**
 * How to clear a standing microphone refusal, which Chrome will not ask about
 * again. A path to copy rather than a link: Chrome refuses navigation to chrome://
 * from an extension page, and a link that does nothing when clicked is worse.
 */
export function MicrophoneRecover() {
  return (
    <p id="recover" className="text-prose text-body m-0">
      {t('extension.microphone.recoverBefore')}
      <code className="bg-muted text-foreground rounded px-1 py-0.5 select-all">
        chrome://settings/content/microphone
      </code>
      {t('extension.microphone.recoverAfter')}
    </p>
  );
}
