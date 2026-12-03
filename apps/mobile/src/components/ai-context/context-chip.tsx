/**
 * The AI Context the next conversation starts with, as a quiet row under the language
 * pair: a sparkle, the context's name (or None), and a chevron that opens the choice.
 * Locked while a conversation runs — a context applies from the start — as web locks
 * its selector.
 */

import { useState } from 'react';
import { Pressable } from 'react-native';
import { ChevronDown, Sparkles } from 'lucide-react-native';
import { useAiContextChoice } from '@/ai-context/use-ai-context-choice';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { useT } from '@/i18n/locale-provider';
import { ContextChoiceSheet } from './context-choice-sheet';

export function ContextChip({ locked }: { locked: boolean }) {
  const t = useT();
  const { available, chosen, choose } = useAiContextChoice();
  const [open, setOpen] = useState(false);
  const name = chosen?.name ?? t('web.translate.contextNone');

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        disabled={locked}
        accessibilityRole="button"
        accessibilityLabel={`${t('web.translate.context')}: ${name}`}
        accessibilityHint={locked ? t('web.translate.contextLocked') : undefined}
        accessibilityState={{ disabled: locked }}
        className="min-h-10 flex-row items-center gap-2 self-center rounded-full border border-border px-4 active:bg-muted"
      >
        <Icon as={Sparkles} size={16} className="text-muted-foreground" />
        <Text className={locked ? 'text-sm text-muted-foreground' : 'text-sm'} numberOfLines={1}>
          {name}
        </Text>
        {locked ? null : <Icon as={ChevronDown} size={16} className="text-muted-foreground" />}
      </Pressable>
      <ContextChoiceSheet
        visible={open}
        onClose={() => setOpen(false)}
        available={available.data}
        loading={available.isPending}
        failed={available.isError}
        onRetry={() => void available.refetch()}
        chosenId={chosen?.id ?? null}
        onChoose={choose}
      />
    </>
  );
}
