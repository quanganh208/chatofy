/**
 * Asking before something that cannot be taken back: delete, sign out. Web's
 * `AlertDialog`, as a sheet — the phone's own system alert would drop the app's face,
 * type and colours for the one moment the reader most needs to read carefully.
 *
 * The confirm is filled in the `live` colour when `destructive`, never with the accent:
 * the screen's accent is the action it exists for, and this is not it. Cancel is the
 * quiet outline beside it. While `busy` the confirm shows a spinner and refuses presses.
 */

import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';
import { BottomSheet } from './bottom-sheet';
import { GhostButton } from './ghost-button';
import { InlineNotice } from './inline-notice';

interface ConfirmSheetProps {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  destructive?: boolean;
  busy?: boolean;
  /** A refusal stays here, where pressing again is the retry. */
  error?: string | null;
  /** The confirm stays off until this is false: a typed name that must match, say. */
  disabled?: boolean;
  /** Drawn between the message and the buttons, such as a field to type into. */
  children?: ReactNode;
  /** iOS: called once the sheet has finished sliding away (see `useSheetHandoff`). */
  onDismiss?: () => void;
}

export function ConfirmSheet({
  visible,
  title,
  message,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
  destructive = true,
  busy = false,
  error = null,
  disabled = false,
  children,
  onDismiss,
}: ConfirmSheetProps) {
  return (
    <BottomSheet
      visible={visible}
      title={title}
      closeLabel={cancelLabel}
      onClose={onCancel}
      onDismiss={onDismiss}
    >
      <Text className="text-base leading-6 text-prose">{message}</Text>
      {children}
      {error ? <InlineNotice tone="error" message={error} /> : null}
      <View className="mt-4 gap-2">
        <Pressable
          onPress={onConfirm}
          disabled={busy || disabled}
          accessibilityRole="button"
          accessibilityState={{ disabled: busy || disabled, busy }}
          className={cn(
            'min-h-12 items-center justify-center rounded-md px-4',
            disabled && 'opacity-50',
            destructive ? 'bg-live-fill active:opacity-90' : 'bg-foreground active:opacity-90',
          )}
        >
          {busy ? (
            <ActivityIndicator
              className={destructive ? 'text-on-live-fill' : 'text-primary-foreground'}
            />
          ) : (
            <Text
              className={cn(
                'text-base font-semibold',
                destructive ? 'text-on-live-fill' : 'text-primary-foreground',
              )}
            >
              {confirmLabel}
            </Text>
          )}
        </Pressable>
        <GhostButton label={cancelLabel} onPress={onCancel} disabled={busy} />
      </View>
    </BottomSheet>
  );
}
