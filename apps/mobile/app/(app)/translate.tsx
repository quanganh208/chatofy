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
import { useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { Maximize2, Settings2 } from 'lucide-react-native';
import type { LanguageCode } from '@chatofy/types';
import { HISTORY_LIMITS } from '@chatofy/types';
import { ContextChip } from '@/components/ai-context/context-chip';
import { AfterStopPanel } from '@/components/translate/after-stop-panel';
import { CaptionView } from '@/components/translate/caption-view';
import {
  DisplaySettingsSheet,
  type DisplayTab,
} from '@/components/translate/display-settings-sheet';
import { LanguageBar } from '@/components/translate/language-bar';
import { ReadinessNotice } from '@/components/translate/readiness-notice';
import { StatusStrip } from '@/components/translate/status-strip';
import { TranslateControls } from '@/components/translate/translate-controls';
import { TranslateSkeleton } from '@/components/translate/translate-skeleton';
import { TranscriptView } from '@/components/translate/transcript-view';
import { VoiceSettingsSheet } from '@/components/translate/voice-settings-sheet';
import { HeaderAction } from '@/components/ui/header-action';
import { Text } from '@/components/ui/text';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useAiContextChoice } from '@/ai-context/use-ai-context-choice';
import { useLocale, useT } from '@/i18n/locale-provider';
import { useImmersiveChrome } from '@/navigation/use-immersive-chrome';
import { selectionTick, setKeepAwake } from '@/native/optional-native';
import { useAccountPreferences } from '@/preferences/account-preferences';
import { useHoldAccountPreferences } from '@/preferences/use-hold-account-preferences';
import { useTheme } from '@/providers/theme-provider';
import { effectiveStageAppearance } from '@/translate/display-settings';
import { recordingOffsetMs } from '@/translate/elapsed-time';
import { sessionVoiceOptions, spokenLanguagesOf } from '@/translate/language-voice';
import { readingStyle } from '@/translate/reading-style';
import {
  parseConversationMode,
  readRememberedMode,
  rememberMode,
} from '@/translate/remembered-mode';
import { isRunning, statusKey } from '@/translate/status-text';
import { liveLines, transcriptBlocks } from '@/translate/transcript-blocks';
import { pairForMode, type ConversationMode } from '@/translate/translate-mode';
import { useConversationAudioUpload } from '@/translate/use-conversation-audio-upload';
import { useDisplaySettings } from '@/translate/use-display-settings';
import { useLanguageVoices } from '@/translate/use-language-voices';
import { useSaveConversation } from '@/translate/use-save-conversation';
import { useTranslateConversation } from '@/translate/use-translate-conversation';
import { useTranslateSettings } from '@/translate/use-translate-settings';
import { Screen } from '@/ui/components/screen';

const MODES: ConversationMode[] = ['one-way', 'two-way'];
const MODE_LABEL = {
  'one-way': 'web.translate.modeOneWay',
  'two-way': 'web.translate.modeTwoWay',
} as const;

export default function TranslateScreen() {
  const t = useT();
  const { locale } = useLocale();
  const { scheme } = useTheme();
  const { hydrated } = useAccountPreferences();
  const aiContext = useAiContextChoice();
  const params = useLocalSearchParams<{ mode?: string }>();
  const { settings, update } = useTranslateSettings();
  const voices = useLanguageVoices();
  const { display, change: changeDisplay } = useDisplaySettings();
  const conversation = useTranslateConversation();
  const { status, stop, identity } = conversation;
  const running = isRunning(status);

  const audioOffsetMs = recordingOffsetMs(
    conversation.recordingStartedAtMs,
    identity?.startedAt ?? null,
    HISTORY_LIMITS.MAX_DURATION_MS,
  );
  const save = useSaveConversation({
    status,
    conversation: conversation.conversation,
    identity,
    pauses: conversation.pauses,
    offsetPauses: conversation.offsetPauses,
    audioOffsetMs,
    titleLanguage: locale as LanguageCode,
  });
  const upload = useConversationAudioUpload({
    conversationId: identity?.id ?? null,
    startedAt: identity?.startedAt ?? null,
    recording: conversation.recording,
    saved: save.saved,
  });

  const [mode, setMode] = useState<ConversationMode>(
    () => parseConversationMode(params.mode) ?? readRememberedMode(),
  );
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [captionsOpen, setCaptionsOpen] = useState(false);
  const [displayTab, setDisplayTab] = useState<DisplayTab | null>(null);
  const [starting, setStarting] = useState(false);
  const navigation = useNavigation();
  const router = useRouter();

  // Switching tabs ends the conversation (and frees the microphone for a meeting).
  useFocusEffect(useCallback(() => () => stop(), [stop]));
  // A voice changed on another device waits for the next start, not the middle of a sentence.
  useHoldAccountPreferences(running);
  // The bar would sit under the microphone button while a conversation runs.
  useImmersiveChrome('translate', running);
  // A conversation must not be cut off by the phone going to sleep mid-sentence.
  useEffect(() => {
    setKeepAwake(running);
    return () => setKeepAwake(false);
  }, [running]);

  // Display settings and full-screen captions sit at the header's right, where a
  // phone app keeps a screen's own tools.
  useEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <View className="flex-row">
          <HeaderAction
            icon={Settings2}
            label={t('web.translate.displaySettings')}
            onPress={() => setDisplayTab('layout')}
          />
          <HeaderAction
            icon={Maximize2}
            label={t('web.translate.fullscreen')}
            onPress={() => setCaptionsOpen(true)}
          />
        </View>
      ),
    });
  }, [navigation, t]);

  // Home asked for a mode: honoured when it arrives on an already-open screen too,
  // adjusted during render rather than in an effect. A mode asked for while a
  // conversation runs is not applied.
  const asked = parseConversationMode(params.mode);
  const [seenAsk, setSeenAsk] = useState(asked);
  if (asked !== seenAsk) {
    setSeenAsk(asked);
    if (asked && !running) setMode(asked);
  }
  // The tab stays mounted, so the same ask again would arrive as an unchanged param and
  // be missed. Clearing it once read makes every ask from Home a change.
  useEffect(() => {
    if (asked) router.setParams({ mode: undefined });
  }, [asked, router]);
  useEffect(() => rememberMode(mode), [mode]);

  // The stored pair as this mode runs it: two-way never starts in a pair it cannot run.
  const pair = pairForMode(settings.pair, mode);
  // The transcript is read against the pair it STARTED with, not the picker's.
  const readPair = identity?.pair ?? pair;
  const spokenLanguages = spokenLanguagesOf(pair, mode);
  // Read by the speaker as a stage is built, so the latest volume is always the one used.
  const setupForRef = useRef(voices.setupFor);
  useEffect(() => {
    setupForRef.current = voices.setupFor;
  }, [voices.setupFor]);

  const state = conversation.conversation;
  const blocks = transcriptBlocks(state, readPair, {
    startedAtMs: identity ? Date.parse(identity.startedAt) : null,
    pauses: conversation.offsetPauses,
    audioOffsetMs,
    showTime: display.appearance.showTime,
  });
  const live = liveLines(conversation.liveTurns, new Set(blocks.flatMap((b) => b.sessionIds)));
  const reading = readingStyle(display.appearance, display.textSize, scheme);
  const stage = effectiveStageAppearance(display);
  const stageReading = readingStyle(stage.appearance, stage.textSize, scheme);
  const latestLive = live.at(-1);
  const latestBlock = blocks.at(-1);
  const captionLine = latestLive
    ? { translation: latestLive.translation, source: latestLive.sourceText, live: true }
    : latestBlock
      ? {
          translation: latestBlock.targetText,
          source: latestBlock.inTarget ? '' : latestBlock.sourceText,
          live: false,
        }
      : null;

  async function start() {
    if (starting || aiContext.awaitingContext) return;
    setStarting(true);
    try {
      await conversation.start({
        pair,
        mode,
        voice: sessionVoiceOptions(voices.setupFor, spokenLanguages),
        micProcessing: settings.micProcessing,
        ...(aiContext.hints ? { hints: aiContext.hints } : {}),
        volumeFor: (language) => setupForRef.current(language ?? readPair.target).volume,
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
        <TranslateSkeleton />
      </Screen>
    );
  }

  return (
    <Screen scroll={false} edges={['left', 'right']}>
      <ToggleGroup
        type="single"
        value={mode}
        disabled={running}
        // Tapping the selected segment deselects it in the primitive; a mode is never
        // "none", so that tap changes nothing.
        onValueChange={(value) => {
          const next = MODES.find((m) => m === value);
          if (next && next !== mode) {
            selectionTick();
            setMode(next);
          }
        }}
        accessibilityLabel={t('mobile.translate.modeLabel')}
      >
        {MODES.map((m) => (
          <ToggleGroupItem key={m} value={m} accessibilityLabel={t(MODE_LABEL[m])}>
            <Text>{t(MODE_LABEL[m])}</Text>
          </ToggleGroupItem>
        ))}
      </ToggleGroup>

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
          blocks={blocks}
          live={live}
          display={display}
          reading={reading}
          running={running}
          speakers={state.speakers}
          attributions={state.attributions}
          speakerActions={conversation}
        />
      </View>

      <StatusStrip
        status={status}
        level={conversation.level}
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
        line={captionLine}
        status={t(statusKey(status))}
        emptyText={t('web.translate.transcriptEmpty')}
        reading={stageReading}
        font={stage.appearance.font}
        onDisplay={() => setDisplayTab('stage')}
        onClose={() => setCaptionsOpen(false)}
      >
        {captionsOpen ? displaySheet : null}
      </CaptionView>
      {captionsOpen ? null : displaySheet}

      <VoiceSettingsSheet
        visible={voiceOpen}
        onClose={() => setVoiceOpen(false)}
        languages={spokenLanguagesOf(readPair, mode)}
        running={running}
        setupFor={voices.setupFor}
        onChange={voices.change}
        onVolume={(language, volume) => {
          conversation.setVolume(volume, language);
          // A one-way reply carries no language tag: its stage is the target's.
          if (language === readPair.target) conversation.setVolume(volume);
        }}
      />
    </Screen>
  );
}
