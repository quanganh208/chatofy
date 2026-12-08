'use client';

import { useId } from 'react';
import { Sparkles } from 'lucide-react';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@chatofy/ui/react';
import type { TranslationContext } from '@chatofy/types';
import type { ContextGroup } from '@/hooks/use-available-translation-contexts';
import type { TranslationContextsState } from '@/hooks/use-translation-contexts';
import { useTranslate } from '@/i18n/provider';
import { cn } from '@/lib/utils';

/**
 * Which saved AI Context a conversation runs under.
 *
 * **Groups by scope**: personal first, then each team the reader belongs to,
 * under the team's name. A reader in no team gets one group with no label, so
 * the list renders flat, exactly as it did before teams existed. The active
 * workspace never filters this list — it decides which library the editors
 * manage, not which contexts a session may run under.
 *
 * **Renders nothing when every group is empty**, mirroring `VoicePicker`'s
 * render-nothing case and for the same reason: an account that has authored no
 * contexts has no choice to make, and a picker with one item in it is a control
 * that cannot do anything. `ready` is load-bearing — an empty list is only an
 * answer once the request that fills it has finished, so a list still loading
 * renders nothing rather than flashing "None" and then a real list.
 *
 * A `Select`, so it spends **no accent**: the screen's one accent-filled control
 * is Start, and this picker must not become a second one. `bg-primary` never
 * appears on a trigger.
 *
 * `disabled` while a conversation runs, with the words saying why — the same rule
 * every other setting that travels on `client.session.start` follows. The hints
 * are resolved once when the session starts and `ConversationSession` holds them
 * for the whole run, so a live control would accept the press and change nothing
 * until the next conversation.
 *
 * The label is always `sr-only`: both hosts name the control themselves, the
 * Settings row with its own label and the dock inside the trigger. It stays in the
 * document because `aria-labelledby` on the trigger points at it. Both hosts also
 * say why the picker is fixed, so it draws the select and nothing else.
 *
 * `dock` is the translate dock, one centred row of buttons. A label stacked over
 * the select, or a note under it, makes this box taller than its neighbours and
 * pushes the select off their line. So with no context chosen the trigger shows
 * "AI Context" where Settings shows "None", and the spoken value stays "None".
 */

/**
 * Stands in for "no context at all".
 *
 * Not the empty string: Radix reserves that as the value a Select reports while
 * it holds nothing, which is the placeholder state this control never wants to be
 * in — "None" is a choice a reader makes, not an empty field.
 */
const NO_CONTEXT = '__no_context__';

interface ContextPickerProps {
  groups: ContextGroup[];
  status: TranslationContextsState;
  /** The stored selection, or null for none. */
  value: string | null;
  /** A conversation is running, so the context is fixed for its duration. */
  running?: boolean;
  /** In the translate dock: an icon, and the control's name while nothing is chosen. */
  dock?: boolean;
  onChange: (contextId: string | null) => void;
}

export function ContextPicker({
  groups,
  status,
  value,
  running,
  dock = false,
  onChange,
}: ContextPickerProps) {
  const t = useTranslate();
  const labelId = useId();

  const contexts = groups.flatMap((group) => group.contexts);
  if (status !== 'ready' || contexts.length === 0) return null;

  // The stored id resolved against the list, so a selection naming a context that
  // no longer exists reads as "None" rather than leaving the Select holding a
  // value no item carries.
  const selected = contexts.find((context) => context.id === value);
  const chosen = selected?.name ?? t('web.translate.contextNone');
  // A phone column has no room for "AI Context", so there the icon stands alone,
  // like the icon buttons next to it. The value is read out either way.
  const showsName = dock && !selected;

  const items = (list: TranslationContext[]) =>
    list.map((context) => (
      <SelectItem key={context.id} value={context.id}>
        {context.name}
      </SelectItem>
    ));

  return (
    <div className="relative min-w-0">
      <span id={labelId} className="sr-only">
        {t('web.translate.context')}
      </span>
      <Select
        value={selected?.id ?? NO_CONTEXT}
        disabled={running}
        onValueChange={(next) => onChange(next === NO_CONTEXT ? null : next)}
      >
        <SelectTrigger
          aria-labelledby={labelId}
          className={cn(
            'w-full',
            // The value fills the middle, so a short name stays beside the icon. Under
            // touch the text keeps the size of the buttons next to it.
            dock &&
              'gap-1 px-2 pointer-coarse:text-body *:data-[slot=select-value]:flex-1 @[28rem]/main:px-3 @[72rem]/main:gap-2',
          )}
        >
          {/* Beside the word where the dock's buttons carry theirs. */}
          {dock ? (
            <Sparkles
              aria-hidden
              className={cn('@[72rem]/main:block', showsName ? '@[28rem]/main:hidden' : 'hidden')}
            />
          ) : null}
          <SelectValue>
            <span
              aria-hidden={showsName || undefined}
              className={cn(dock && 'truncate', showsName && 'hidden @[28rem]/main:block')}
            >
              {showsName ? t('web.translate.context') : chosen}
            </span>
            {showsName ? <span className="sr-only">{chosen}</span> : null}
          </SelectValue>
        </SelectTrigger>
        <SelectContent className="max-h-[min(18rem,var(--radix-select-content-available-height))]">
          <SelectItem value={NO_CONTEXT}>{t('web.translate.contextNone')}</SelectItem>
          {groups.map((group) =>
            group.label === null ? (
              items(group.contexts)
            ) : (
              <SelectGroup key={group.key}>
                <SelectLabel>{group.label}</SelectLabel>
                {items(group.contexts)}
              </SelectGroup>
            ),
          )}
        </SelectContent>
      </Select>
    </div>
  );
}
