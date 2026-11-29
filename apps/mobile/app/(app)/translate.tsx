/**
 * Translate: one screen for both ways a conversation runs, read top to bottom in the
 * order a reader needs it — the mode, the languages, the conversation, what it is
 * doing, and the controls in thumb reach.
 *
 * The mode is web's two pages as one segmented control: one-way declares the source
 * (or auto-detects it), two-way identifies each turn. Home opens it in either mode
 * (`?mode=two-way`); otherwise it opens the way it was last left. The mode and the
 * pair lock while a conversation runs, because both are stamped into it at start.
 */

import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { Maximize2, Type } from 'lucide-react-native';
import { AUTO_DETECT, type LanguageCode } from '@chatofy/types';
import { ContextChip } from '@/components/ai-context/context-chip';
import { CaptionView } from '@/components/translate/caption-view';
import { LanguageBar } from '@/components/translate/language-bar';
import { StatusStrip } from '@/components/translate/status-strip';
import { TranslateControls } from '@/components/translate/translate-controls';
import { TurnList } from '@/components/translate/turn-list';
import { VoiceSheet } from '@/components/translate/voice-sheet';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Text } from '@/components/ui/text';
import { useAiContextChoice } from '@/ai-context/use-ai-context-choice';
import { useT } from '@/i18n/locale-provider';
import { useImmersiveChrome } from '@/navigation/use-immersive-chrome';
import { selectionTick, setKeepAwake } from '@/native/optional-native';
import { HeaderAction } from '@/components/ui/header-action';
import { useHoldAccountPreferences } from '@/preferences/use-hold-account-preferences';
import {
  parseConversationMode,
  readRememberedMode,
  rememberMode,
} from '@/translate/remembered-mode';
import { nextReadingSize, type ReadingSize } from '@/translate/reading-size';
import { readReadingSize, rememberReadingSize } from '@/translate/remembered-reading-size';
import { isRunning, statusKey } from '@/translate/status-text';
import { turnRows } from '@/translate/turn-display';
import { asksTwoWay, pairForMode, type ConversationMode } from '@/translate/translate-mode';
import { withVoiceGender } from '@/translate/translate-settings';
import { useSaveConversation } from '@/translate/use-save-conversation';
import { useTranslateConversation } from '@/translate/use-translate-conversation';
import { useTranslateSettings } from '@/translate/use-translate-settings';
import { Screen } from '@/ui/components/screen';

const MODES: ConversationMode[] = ['one-way', 'two-way'];

export default function TranslateScreen() {
  const t = useT();
  const aiContext = useAiContextChoice();
  const params = useLocalSearchParams<{ mode?: string }>();
  const { settings, update } = useTranslateSettings();
  const conversation = useTranslateConversation();
  const { status, stop } = conversation;
  const save = useSaveConversation({
    status,
    conversation: conversation.conversation,
    identity: conversation.identity,
    pauses: conversation.pauses,
  });
  const [mode, setMode] = useState<ConversationMode>(
    () => parseConversationMode(params.mode) ?? readRememberedMode(),
  );
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [captionsOpen, setCaptionsOpen] = useState(false);
  const [readingSize, setReadingSize] = useState<ReadingSize>(readReadingSize);
  const navigation = useNavigation();
  const router = useRouter();
  const [starting, setStarting] = useState(false);

  // Switching tabs ends the conversation (and frees the microphone for a meeting).
  useFocusEffect(
    useCallback(() => {
      return () => stop();
    }, [stop]),
  );

  const running = isRunning(status);
  // A voice changed on another device waits for the next start, not the middle of a sentence.
  useHoldAccountPreferences(running);
  // The bar would sit under the microphone button while a conversation runs.
  useImmersiveChrome('translate', running);
  // A conversation must not be cut off by the phone going to sleep mid-sentence.
  useEffect(() => {
    setKeepAwake(running);
    return () => setKeepAwake(false);
  }, [running]);

  // Text size and full-screen captions sit at the header's right, where a phone app
  // keeps a screen's own tools.
  useEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <View className="flex-row">
          <HeaderAction
            icon={Type}
            label={t('web.translate.textSize')}
            onPress={() =>
              setReadingSize((size) => {
                const next = nextReadingSize(size);
                rememberReadingSize(next);
                return next;
              })
            }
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
  // The tab stays mounted, so the same ask again (Home → two-way, switch to one-way,
  // Home → two-way) would arrive as an unchanged param and be missed. Clearing it once
  // read makes every ask from Home a change.
  useEffect(() => {
    if (asked) router.setParams({ mode: undefined });
  }, [asked, router]);
  useEffect(() => rememberMode(mode), [mode]);

  // The stored pair as this mode runs it: two-way never starts in a pair it cannot run.
  const pair = pairForMode(settings.pair, mode);
  // The pair the transcript is read against is the one it STARTED with, not the picker's.
  const outputLanguage = conversation.identity?.pair.target ?? pair.target;

  const rows = turnRows(
    conversation.conversation.turns,
    conversation.conversation.displays,
    conversation.conversation.unheard,
    conversation.liveTurns,
    outputLanguage,
  );

  async function start() {
    if (starting) return;
    setStarting(true);
    try {
      await conversation.start({ ...settings, pair }, mode, aiContext.hints);
    } finally {
      setStarting(false);
    }
  }

  // Languages a translation may be spoken in: both sides of a two-way pair, else the output.
  const spokenLanguages: LanguageCode[] =
    asksTwoWay(pair, mode) && pair.source !== AUTO_DETECT
      ? [pair.source, pair.target]
      : [pair.target];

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

      <View className="-mx-4 flex-1 px-4">
        <TurnList rows={rows} emptyText={t('web.translate.transcriptEmpty')} size={readingSize} />
      </View>

      <StatusStrip
        status={status}
        level={conversation.level}
        error={conversation.error}
        identity={conversation.identity}
        languageMode={conversation.languageMode}
        save={save.state}
        onRetrySave={save.retry}
      />

      <TranslateControls
        status={status}
        starting={starting}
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
        rows={rows}
        status={t(statusKey(status))}
        emptyText={t('web.translate.transcriptEmpty')}
        onClose={() => setCaptionsOpen(false)}
      />

      <VoiceSheet
        visible={voiceOpen}
        onClose={() => setVoiceOpen(false)}
        languages={spokenLanguages}
        voiceGender={settings.voiceGender}
        voices={settings.voices}
        onGender={(voiceGender) => update((current) => withVoiceGender(current, voiceGender))}
        onVoice={(language, token) =>
          update((current) => {
            const voices = { ...current.voices };
            if (token === undefined) delete voices[language];
            else voices[language] = token;
            return { ...current, voices };
          })
        }
      />
    </Screen>
  );
}

const MODE_LABEL = {
  'one-way': 'web.translate.modeOneWay',
  'two-way': 'web.translate.modeTwoWay',
} as const;
