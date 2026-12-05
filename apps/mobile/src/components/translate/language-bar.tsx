/**
 * The language pair: where the speech comes from, a swap, and what it becomes.
 *
 * Two quiet buttons with a caption over the language, and a round swap between them
 * that stays above both, as on web. Each side opens a sheet of choices. In two-way
 * mode only the languages two-way can run with are pressable — the rest are listed with
 * the reason — and Auto-detect is not offered,
 * since every turn is identified anyway. Locked while a conversation runs, because the
 * pair is stamped into the session at start.
 */

import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { ArrowLeftRight } from 'lucide-react-native';
import {
  AUTO_DETECT,
  LANGUAGE_CODES,
  type LanguageCode,
  type SessionLanguagePair,
} from '@chatofy/types';
import type { Translate } from '@chatofy/i18n';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { useLocale, useT } from '@/i18n/locale-provider';
import { cn } from '@/lib/utils';
import { selectionTick } from '@/native/optional-native';
import { languageNameKey, sentenceLanguageName } from '@/translate/status-text';
import {
  pairForMode,
  sourceChoices,
  swapPair,
  targetChoices,
  withSource,
  withTarget,
  type ConversationMode,
  type SourceChoice,
} from '@/translate/translate-mode';
import { BottomSheet } from '@/ui/components/bottom-sheet';
import { ListRow } from '@/ui/components/list-row';
import { useElevation } from '@/ui/elevation';

interface LanguageBarProps {
  pair: SessionLanguagePair;
  mode: ConversationMode;
  locked: boolean;
  onChange: (pair: SessionLanguagePair) => void;
}

type OpenSheet = 'source' | 'target' | null;

function sourceLabel(t: Translate, choice: SourceChoice): string {
  return choice === AUTO_DETECT ? t('web.translate.autoDetect') : t(languageNameKey(choice));
}

export function LanguageBar({ pair, mode, locked, onChange }: LanguageBarProps) {
  const t = useT();
  const { locale } = useLocale();
  const lift = useElevation('sm');
  const [open, setOpen] = useState<OpenSheet>(null);
  const swapped = swapPair(pair);
  const canSwap = !locked && swapped !== null;
  // Every change passes through the mode's rule, so two-way never holds a pair it cannot run.
  const choose = (next: SessionLanguagePair) => {
    onChange(pairForMode(next, mode));
    setOpen(null);
  };

  // Two-way lists the languages it cannot run yet, unpressable and saying why, as web
  // does: a language that simply vanished would read as never supported.
  const unavailable = (offered: readonly SourceChoice[], except?: LanguageCode) =>
    mode === 'two-way'
      ? LANGUAGE_CODES.filter((code) => code !== except && !offered.includes(code)).map((code) => (
          <ListRow
            key={code}
            title={t(languageNameKey(code))}
            subtitle={t('web.translate.twoWayLanguageUnavailable')}
          />
        ))
      : null;

  const side = (which: 'source' | 'target', label: string, caption: string) => (
    <Pressable
      disabled={locked}
      onPress={() => setOpen(which)}
      accessibilityRole="button"
      accessibilityLabel={`${caption}: ${label}`}
      accessibilityState={{ disabled: locked }}
      style={locked ? undefined : lift}
      className={cn(
        'min-h-14 flex-1 justify-center gap-1 rounded-md border border-border px-4 py-2',
        locked ? 'bg-muted active:bg-muted' : 'bg-secondary active:bg-accent-subtle',
        which === 'target' && 'items-end',
      )}
    >
      <Text className="text-xs font-medium uppercase text-muted-foreground">{caption}</Text>
      <Text className="text-md font-semibold" numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );

  return (
    <View className="flex-row items-center">
      {side('source', sourceLabel(t, pair.source), t('web.translate.languagePairSource'))}
      <Pressable
        disabled={!canSwap}
        onPress={() => {
          if (!swapped) return;
          selectionTick();
          onChange(pairForMode(swapped, mode));
        }}
        accessibilityRole="button"
        accessibilityLabel={
          swapped
            ? t('web.translate.languagePairSwap', {
                from: sentenceLanguageName(locale, t(languageNameKey(pair.target))),
                to: sentenceLanguageName(locale, sourceLabel(t, pair.source)),
              })
            : t('web.translate.languagePairSwapDetect')
        }
        accessibilityState={{ disabled: !canSwap }}
        style={canSwap ? lift : undefined}
        // Overlaps both sides by a little, so it reads as the hinge between them.
        className="z-10 -mx-2 h-12 w-12 items-center justify-center rounded-full border border-border bg-card active:bg-muted"
      >
        <Icon
          as={ArrowLeftRight}
          className={canSwap ? 'text-foreground' : 'text-muted-foreground'}
        />
      </Pressable>
      {side('target', t(languageNameKey(pair.target)), t('web.translate.languagePairTarget'))}

      <BottomSheet
        visible={open === 'source'}
        title={t('web.translate.languagePairSource')}
        closeLabel={t('web.history.cancel')}
        onClose={() => setOpen(null)}
      >
        {sourceChoices(pair.target, mode).map((choice) => (
          <ListRow
            key={choice}
            title={sourceLabel(t, choice)}
            selected={choice === pair.source}
            onPress={() => choose(withSource(pair, choice))}
          />
        ))}
        {unavailable(sourceChoices(pair.target, mode), pair.target)}
      </BottomSheet>

      <BottomSheet
        visible={open === 'target'}
        title={t('web.translate.languagePairTarget')}
        closeLabel={t('web.history.cancel')}
        onClose={() => setOpen(null)}
      >
        {targetChoices(mode).map((code: LanguageCode) => (
          <ListRow
            key={code}
            title={t(languageNameKey(code))}
            selected={code === pair.target}
            onPress={() => choose(withTarget(pair, code))}
          />
        ))}
        {unavailable(targetChoices(mode))}
      </BottomSheet>
    </View>
  );
}
