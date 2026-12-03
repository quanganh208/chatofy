import { useEffect, useState } from 'react';
import {
  Alert,
  AlertDescription,
  Button,
  SegmentedControl,
  StatusIndicator,
} from '@chatofy/ui/react';
import { OPTIONS_PAGE, openExtensionPage } from '../../src/extension-page-tab';
import { locale, t } from '../../src/i18n';
import { microphonePermission } from '../../src/microphone-permission';
import { voiceOptions } from '../../src/pages/capture-choice-labels';
import { MicrophoneRecover } from '../../src/pages/microphone-recover';
import { Eyebrow, PageHeading, PageLead } from '../../src/pages/page-frame';
import { requestMicrophone, type MicrophoneOutcome } from '../../src/pages/request-microphone';
import { SpeakerLanguagePicker } from '../../src/pages/speaker-language-picker';
import type { AccountSettings } from '../../src/pages/use-account-settings';
import { firstRunPair } from '../../src/speaker-languages';
import { markOptionalStep } from '../../src/setup-progress';
import { SUPPORTED_MEETINGS, type MeetingSite } from '../../src/supported-meeting-url';
import { StepLayout } from './step-layout';

type MicrophoneState = { kind: 'idle' } | { kind: 'asking' } | MicrophoneOutcome;

/** Recorded, then moved on; a failed write still moves on — the step is an offer. */
function finishOptional(step: 'microphone' | 'defaults', onDone: () => void) {
  void markOptionalStep(step)
    .catch((error: unknown) => console.warn(`[chatofy] could not record ${step}`, error))
    .finally(onDone);
}

/**
 * The microphone, offered. Only translating what the reader says needs it, so
 * Skip is always there; both answers record the step as behind the reader. The
 * prompt is raised from this tab directly — a tab is exactly the kind of page that
 * can raise it (`src/microphone-permission.ts`).
 */
export function MicrophoneStep({ onBack, onDone }: { onBack?: () => void; onDone: () => void }) {
  const [state, setState] = useState<MicrophoneState>({ kind: 'idle' });

  useEffect(() => {
    void microphonePermission().then((answer) => {
      if (answer === 'granted')
        setState((now) => (now.kind === 'idle' ? { kind: 'granted' } : now));
    });
  }, []);

  const allow = () => {
    setState({ kind: 'asking' });
    void requestMicrophone().then((outcome) => {
      setState(outcome);
      if (outcome.kind === 'granted') void markOptionalStep('microphone').catch(() => undefined);
    });
  };

  const granted = state.kind === 'granted';
  const blocked = state.kind === 'failed' && state.blocked;
  return (
    <StepLayout
      eyebrow={t('extension.welcome.optional')}
      title={t('extension.welcome.microphoneTitle')}
      lead={t('extension.welcome.microphoneBody')}
      onBack={onBack}
      // Blocked, Chrome will not ask again, so Allow could only fail again: the
      // step's way forward is Continue, and Skip would be a second name for it.
      secondary={
        granted || blocked ? undefined : (
          <Button
            id="welcome-skip"
            variant="ghost"
            onClick={() => finishOptional('microphone', onDone)}
          >
            {t('extension.welcome.skip')}
          </Button>
        )
      }
      primary={
        granted || blocked ? (
          // Keyed apart, so React does not reuse Allow's node for Continue and
          // carry its disabled "asking" look into the new button.
          <Button
            key="continue"
            id="welcome-continue"
            onClick={() => finishOptional('microphone', onDone)}
          >
            {t('extension.welcome.continue')}
          </Button>
        ) : (
          <Button key="allow" id="mic-allow" disabled={state.kind === 'asking'} onClick={allow}>
            {t('extension.settings.allowMicrophone')}
          </Button>
        )
      }
    >
      {granted ? (
        <StatusIndicator
          tone="speaking"
          label={t('extension.welcome.microphoneAllowed')}
          className="text-body -mx-2 w-fit"
        />
      ) : state.kind === 'failed' ? (
        <div className="flex flex-col gap-3">
          <Alert variant="warning" role="alert">
            <AlertDescription>{t(state.message)}</AlertDescription>
          </Alert>
          {/* A Chrome block cannot be cleared from Settings either, so "later in
              Settings" would point at a dead end; the recovery steps replace it. */}
          {state.blocked ? (
            <MicrophoneRecover />
          ) : (
            <p className="text-muted-foreground text-hint m-0">
              {t('extension.welcome.microphoneLater')}
            </p>
          )}
        </div>
      ) : (
        <p className="text-muted-foreground text-hint m-0">{t('extension.microphone.askOnce')}</p>
      )}
    </StepLayout>
  );
}

/**
 * The languages and the voice every call opens with, asked as two questions —
 * what you speak, what the people you call speak — with the first already
 * answered by the guess (the interface language). Saved as they change, through
 * the same account store and worker message the settings page uses — Finish
 * only records that the step is behind the reader.
 */
export function DefaultsStep({
  account,
  onBack,
  onDone,
}: {
  account: AccountSettings;
  onBack?: () => void;
  onDone: () => void;
}) {
  const { settings } = account;
  return (
    <StepLayout
      eyebrow={t('extension.welcome.optional')}
      title={t('extension.welcome.defaultsTitle')}
      lead={t('extension.welcome.defaultsBody')}
      onBack={onBack}
      primary={
        <Button id="welcome-finish" onClick={() => finishOptional('defaults', onDone)}>
          {t('extension.welcome.finish')}
        </Button>
      }
    >
      <div className="flex flex-col gap-6">
        <SpeakerLanguagePicker
          pair={settings?.languagePair ?? firstRunPair(locale)}
          outbound={settings?.outbound ?? false}
          disabled={!settings}
          labels={{
            me: t('extension.welcome.meQuestion'),
            other: t('extension.welcome.otherQuestion'),
          }}
          stacked
          onChange={(languagePair) => account.change({ languagePair })}
          className="max-w-sm"
        />
        <SegmentedControl
          label={t('extension.settings.voice')}
          value={settings?.voice.gender ?? 'female'}
          disabled={!settings}
          options={voiceOptions()}
          onChange={(gender) => account.setVoice({ gender, voice: null }, true)}
          className="w-fit"
        />
      </div>
    </StepLayout>
  );
}

/** Where each platform's calls start. Zoom's web client is the only Zoom that can be captured. */
const MEETING_START_URL: Record<MeetingSite, string> = {
  'meet.google.com': 'https://meet.google.com/',
  'zoom.us': 'https://app.zoom.us/wc/home',
  'facebook.com': 'https://www.facebook.com/messages/',
};

/**
 * Setup is behind the reader. No filled control: the three platforms are equal,
 * and the first Start still has to come from the popup over the call tab — Chrome
 * grants `tabCapture` only to an extension invoked on that tab.
 */
export function DoneView() {
  return (
    <section aria-labelledby="done-title" className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <Eyebrow>{t('extension.page.welcome')}</Eyebrow>
        <PageHeading id="done-title">{t('extension.welcome.doneTitle')}</PageHeading>
        <PageLead>{t('extension.welcome.doneBody')}</PageLead>
      </div>
      <div className="flex flex-wrap gap-2">
        {SUPPORTED_MEETINGS.map((meeting) => (
          <Button
            key={meeting.site}
            variant="outline"
            onClick={() => void chrome.tabs.create({ url: MEETING_START_URL[meeting.site] })}
          >
            {t('extension.welcome.openMeeting', { name: meeting.name })}
          </Button>
        ))}
      </div>
      <div>
        <Button
          variant="ghost"
          className="-mx-3"
          onClick={() => void openExtensionPage(OPTIONS_PAGE)}
        >
          {t('extension.welcome.openSettings')}
        </Button>
      </div>
    </section>
  );
}
