/**
 * What would stop a conversation before the reader presses Start, as web's readiness
 * banner says it: the microphone refused or missing, the translation service not
 * answering, and a balance too low to start or about to run out. One warning, a line
 * per fault, and nothing at all when nothing is wrong.
 *
 * The screen draws it only at rest and without a failure on screen: a refused start
 * already says the same thing about the attempt just made.
 */

import { TriangleAlert } from 'lucide-react-native';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { useT } from '@/i18n/locale-provider';
import { useReadiness } from '@/translate/use-readiness';

export function ReadinessNotice() {
  const t = useT();
  const { micKey, serviceDown, credits } = useReadiness();
  if (!micKey && !serviceDown && !credits) return null;
  return (
    <Alert variant="warning" icon={TriangleAlert}>
      {micKey ? <AlertDescription>{t(micKey)}</AlertDescription> : null}
      {serviceDown ? (
        <AlertDescription>{t('web.translate.serviceUnreachable')}</AlertDescription>
      ) : null}
      {credits ? (
        <AlertDescription>
          {'amount' in credits
            ? t(credits.key, { credits: t(credits.amount.key, credits.amount.vars) })
            : t(credits.key)}
        </AlertDescription>
      ) : null}
    </Alert>
  );
}
