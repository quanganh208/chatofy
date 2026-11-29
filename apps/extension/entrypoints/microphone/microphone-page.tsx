import { useEffect, useRef, useState } from 'react';
import { Alert, AlertDescription, Button, StatusIndicator } from '@chatofy/ui/react';
import type { MessageKey } from '@chatofy/i18n';
import { t } from '../../src/i18n';
import { microphonePermission } from '../../src/microphone-permission';
import { MicrophoneRecover } from '../../src/pages/microphone-recover';
import { PageFrame, PageHeading } from '../../src/pages/page-frame';
import { requestMicrophone } from '../../src/pages/request-microphone';

/**
 * The one page that can raise Chrome's microphone prompt for the settings page,
 * the popup and the overlay (`openMicrophonePermissionPage`).
 *
 * Why a whole page exists for one call is in `src/microphone-permission.ts`. It asks
 * as soon as it opens: someone who arrived here already asked for this, and making
 * them click a second button to reach the prompt buys nothing. The button stays for
 * the retry after a dismissal.
 *
 * `#outcome` carries `data-outcome="ok" | "bad"` once Chrome has answered, which is
 * what the e2e harness waits on.
 */

type Outcome =
  | { kind: 'asking' }
  | { kind: 'ok'; message: MessageKey }
  | { kind: 'bad'; message: MessageKey; blocked: boolean };

export function MicrophonePage() {
  const [outcome, setOutcome] = useState<Outcome>({ kind: 'asking' });
  const asked = useRef(false);

  const ask = () => {
    setOutcome({ kind: 'asking' });
    void requestMicrophone().then((result) =>
      setOutcome(
        result.kind === 'granted'
          ? { kind: 'ok', message: 'extension.microphone.granted' }
          : { kind: 'bad', message: result.message, blocked: result.blocked },
      ),
    );
  };

  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    void microphonePermission().then((state) => {
      if (state === 'granted')
        setOutcome({ kind: 'ok', message: 'extension.microphone.alreadyGranted' });
      else ask();
    });
  }, []);

  return (
    <PageFrame pageName={t('extension.page.microphone')}>
      <section aria-labelledby="microphone-title" className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <PageHeading id="microphone-title">{t('extension.microphone.title')}</PageHeading>
          <p className="text-prose text-body m-0 text-pretty">
            {t('extension.microphone.whyBefore')}
            <strong className="text-foreground font-semibold">
              {t('extension.microphone.whyEmphasis')}
            </strong>
            {t('extension.microphone.whyAfter')}
          </p>
          {/* Said here because Chrome's prompt cannot say it: the grant is given to
              the extension once and reused by every call after this. */}
          <p className="text-muted-foreground text-hint m-0">{t('extension.microphone.askOnce')}</p>
        </div>

        {outcome.kind === 'ok' ? (
          <div id="outcome" data-outcome="ok">
            <StatusIndicator
              tone="speaking"
              label={t(outcome.message)}
              className="text-body -mx-2 h-auto w-fit whitespace-normal"
            />
          </div>
        ) : null}
        {outcome.kind === 'bad' ? (
          <div id="outcome" data-outcome="bad" className="flex flex-col gap-3">
            <Alert variant="warning" role="alert">
              <AlertDescription>{t(outcome.message)}</AlertDescription>
            </Alert>
            {/* Only for a standing block. A prompt just dismissed is shown again by
                the button, and sending someone into Chrome's settings for that is
                sending them somewhere they do not need to go. */}
            {outcome.blocked ? <MicrophoneRecover /> : null}
          </div>
        ) : null}

        {outcome.kind !== 'ok' ? (
          <div>
            {/* Blocked, "Allow" would promise a prompt Chrome will not show: the
                button only checks again, after the reader cleared the block. */}
            <Button id="ask" disabled={outcome.kind === 'asking'} onClick={ask}>
              {outcome.kind === 'bad' && outcome.blocked
                ? t('extension.page.tryAgain')
                : t('extension.settings.allowMicrophone')}
            </Button>
          </div>
        ) : null}
      </section>
    </PageFrame>
  );
}
