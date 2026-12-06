/**
 * Translate: one screen for both ways a conversation runs, read top to bottom in the
 * order a reader needs it — the mode, the languages, the context, what would stop a
 * start, the conversation, what it is doing, what happened after it, and the controls
 * in thumb reach.
 *
 * The mode is web's two pages as one segmented control: one-way declares the source
 * (or auto-detects it), two-way identifies each turn. Home opens it in either mode
 * (`?mode=two-way`); otherwise it opens the way it was last left. The mode and the
 * pair lock while a conversation runs, because both are stamped into it at start.
 *
 * Web's popovers are sheets here (voice, display, speakers) and its toasts are notices
 * in the page; the copy, the controls and their states are web's.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import type { LanguageCode } from '@chatofy/types';
import { ContextChip } from '@/components/ai-context/context-chip';
import { AfterStopPanel } from '@/components/translate/after-stop-panel';
import { CaptionView } from '@/components/translate/caption-view';
import {
  DisplaySettingsSheet,
  type DisplayTab,
} from '@/components/translate/display-settings-sheet';
import { LanguageBar } from '@/components/translate/language-bar';
import { ModeSwitch } from '@/components/translate/mode-switch';
import { ReadinessNotice } from '@/components/translate/readiness-notice';
import { StatusStrip } from '@/components/translate/status-strip';
import { TranslateControls } from '@/components/translate/translate-controls';
import { TranslateSkeleton } from '@/components/translate/translate-skeleton';
import { TranscriptView } from '@/components/translate/transcript-view';
import { useTranslateScreenChrome } from '@/components/translate/use-translate-screen-chrome';
import { VoiceSettingsSheet } from '@/components/translate/voice-settings-sheet';
import { useAiContextChoice } from '@/ai-context/use-ai-context-choice';
import { useLocale, useT } from '@/i18n/locale-provider';
import { useAccountPreferences } from '@/preferences/account-preferences';
import { useTheme } from '@/providers/theme-provider';
import { sessionVoiceOptions, spokenLanguagesOf } from '@/translate/language-voice';
import { isRunning, statusKey } from '@/translate/status-text';
import { pairForMode } from '@/translate/translate-mode';
import { useConversationPersistence } from '@/translate/use-conversation-persistence';
import { useDisplaySettings } from '@/translate/use-display-settings';
import { useLanguageVoices } from '@/translate/use-language-voices';
import { useLiveVolumes } from '@/translate/use-live-volumes';
import { useTranslateConversation } from '@/translate/use-translate-conversation';
import { useTranslateMode } from '@/translate/use-translate-mode';
import { useTranslateSettings } from '@/translate/use-translate-settings';
import { useTranslateView } from '@/translate/use-translate-view';
import { Screen } from '@/ui/components/screen';

export default function TranslateScreen() {
  const t = useT();
  const { locale } = useLocale();
  const { scheme } = useTheme();
  const { hydrated } = useAccountPreferences();
  const aiContext = useAiContextChoice();
  const { settings, update } = useTranslateSettings();
  const voices = useLanguageVoices();
  const { display, change: changeDisplay } = useDisplaySettings();
  const conversation = useTranslateConversation();
  const { status, stop, identity } = conversation;
  const running = isRunning(status);
  const { audioOffsetMs, save, upload } = useConversationPersistence(
    conversation,
    running,
    locale as LanguageCode,
  );

  const [mode, setMode] = useTranslateMode(running);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [captionsOpen, setCaptionsOpen] = useState(false);
  const [displayTab, setDisplayTab] = useState<DisplayTab | null>(null);
  const [starting, setStarting] = useState(false);
  useTranslateScreenChrome({
    running,
    stop,
    onDisplaySettings: useCallback(() => setDisplayTab('layout'), []),
    onCaptions: useCallback(() => setCaptionsOpen(true), []),
  });

  // The stored pair as this mode runs it: two-way never starts in a pair it cannot run.
  const pair = pairForMode(settings.pair, mode);
  const spokenLanguages = spokenLanguagesOf(pair, mode);
  // Read by the speaker as a stage is built, so the latest volume is always the one used.
  const setupForRef = useRef(voices.setupFor);
  useEffect(() => {
    setupForRef.current = voices.setupFor;
  }, [voices.setupFor]);

  const state = conversation.conversation;
  const view = useTranslateView({
    state,
    liveTurns: conversation.liveTurns,
    identity,
    running,
    pair,
    mode,
    pauses: conversation.pauses,
    audioOffsetMs,
    display,
    scheme,
  });
  // A volume moved mid-conversation, here or in Settings, reaches its gain stage.
  useLiveVolumes({
    running,
    setupFor: voices.setupFor,
    oneWayTarget: view.voiceTarget,
    setVolume: conversation.setVolume,
  });

  async function start() {
    if (starting || aiContext.awaitingContext) return;
    setStarting(true);
    // A one-way reply carries no language tag: its stage plays at this start's target.
    const target = pair.target;
    try {
      await conversation.start({
        pair,
        mode,
        voice: sessionVoiceOptions(voices.setupFor, spokenLanguages),
        micProcessing: settings.micProcessing,
        ...(aiContext.hints ? { hints: aiContext.hints } : {}),
        volumeFor: (language) => setupForRef.current(language ?? target).volume,
      });
    } finally {
      setStarting(false);
    }
  }

  const displaySheet = (
    <DisplaySettingsSheet
      tab={displayTab}
      onTab={setDisplayTab}
      onClose={() => setDisplayTab(null)}
      display={display}
      scheme={scheme}
      onChange={changeDisplay}
    />
  );

  if (!hydrated) {
    return (
      <Screen scroll={false} edges={['left', 'right']}>
        {/* An unreachable service would otherwise leave the skeleton with nothing to say. */}
        <ReadinessNotice />
        <TranslateSkeleton />
      </Screen>
    );
  }

  return (
    <Screen scroll={false} edges={['left', 'right']}>
      <ModeSwitch mode={mode} locked={running} onChange={setMode} />

      <LanguageBar
        pair={pair}
        mode={mode}
        locked={running}
        onChange={(next) => update((current) => ({ ...current, pair: next }))}
      />
      <ContextChip locked={running} />
      {/* A refused start already said the same thing about the attempt just made. */}
      {running || conversation.error ? null : <ReadinessNotice />}

      <View className="-mx-4 flex-1">
        <TranscriptView
          blocks={view.blocks}
          live={view.live}
          display={display}
          reading={view.reading}
          running={running}
          speakers={state.speakers}
          attributions={state.attributions}
          speakerActions={conversation}
        />
      </View>

      <StatusStrip
        status={status}
        levels={conversation.levels}
        pauses={conversation.pauses}
        micPaused={conversation.micPaused}
        error={conversation.error}
        identity={identity}
        languageMode={conversation.languageMode}
        save={save}
        recording={upload}
      />

      {running ? null : (
        <AfterStopPanel
          conversationId={identity?.id ?? null}
          turnCount={state.turns.length}
          stats={conversation.stats}
          saved={save.saved}
          unstored={save.failure === 'terminal' && !save.saved}
          recordingUploading={upload.uploading}
        />
      )}

      <TranslateControls
        status={status}
        starting={starting}
        awaitingContext={aiContext.awaitingContext}
        contextUnready={aiContext.contextUnready}
        speak={settings.speak}
        onSpeak={(speak) => update((current) => ({ ...current, speak }))}
        onVoice={() => setVoiceOpen(true)}
        onStart={() => void start()}
        onEnd={conversation.end}
        onPause={conversation.pause}
        onResume={conversation.resume}
      />

      <CaptionView
        visible={captionsOpen}
        line={view.captionLine}
        status={t(statusKey(status))}
        emptyText={t('web.translate.transcriptEmpty')}
        reading={view.stageReading}
        font={view.stage.appearance.font}
        onDisplay={() => setDisplayTab('stage')}
        onClose={() => setCaptionsOpen(false)}
      >
        {captionsOpen ? displaySheet : null}
      </CaptionView>
      {captionsOpen ? null : displaySheet}

      <VoiceSettingsSheet
        visible={voiceOpen}
        onClose={() => setVoiceOpen(false)}
        languages={view.voiceLanguages}
        running={running}
        setupFor={voices.setupFor}
        onChange={voices.change}
        // Heard as it is dragged; `useLiveVolumes` then pushes the saved value again, harmlessly.
        onVolume={(language, volume) => {
          conversation.setVolume(volume, language);
          // A one-way reply carries no language tag: its stage is the target's.
          if (language === view.voiceTarget) conversation.setVolume(volume);
        }}
      />
    </Screen>
  );
}
