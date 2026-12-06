/**
 * A field on the sign-in screens: its label above, an icon for what it holds (an
 * envelope, a lock, a person), and — for a password — a button that shows or hides
 * what was typed, since a phone keyboard makes a typo easy and the dots hide it.
 * A new password carries its requirement under it (web's `requirement`): the minimum
 * length, ticked once what was typed reaches it.
 *
 * The icon is read from the field's `textContentType`, so a screen declares what the
 * field is once and gets the right autofill and the right glyph together.
 */

import { useId, useState } from 'react';
import { Pressable, TextInput, View, type TextInputProps } from 'react-native';
import { Check, Eye, EyeOff, Lock, Mail, UserRound, type LucideIcon } from 'lucide-react-native';
import { Icon } from '@/components/ui/icon';
import { Label } from '@/components/ui/label';
import { Text } from '@/components/ui/text';
import { useT } from '@/i18n/locale-provider';
import { cn } from '@/lib/utils';
import { useFieldRecess } from '@/ui/elevation';

interface AuthFieldProps extends Omit<TextInputProps, 'accessibilityLabel'> {
  label: string;
  /** A rule a new password must meet, with the length that meets it. */
  requirement?: { text: string; minLength: number };
  /**
   * The form was refused: the box takes the error colour. Web flags every field of a
   * refused form, since the API's answer does not say which one it was.
   */
  invalid?: boolean;
}

function iconFor(type: TextInputProps['textContentType']): LucideIcon | null {
  if (type === 'emailAddress' || type === 'username') return Mail;
  if (type === 'password' || type === 'newPassword') return Lock;
  if (type === 'name') return UserRound;
  return null;
}

export function AuthField({
  label,
  requirement,
  invalid = false,
  secureTextEntry,
  ...input
}: AuthFieldProps) {
  const t = useT();
  const recess = useFieldRecess();
  const labelId = `field-${useId().replace(/[^\w-]/g, '')}`;
  const [revealed, setRevealed] = useState(false);
  const glyph = iconFor(input.textContentType);
  const met = requirement ? (input.value ?? '').length >= requirement.minLength : false;

  return (
    <View className="gap-2">
      <Label nativeID={labelId}>{label}</Label>
      <View
        style={recess}
        className={cn(
          'h-12 flex-row items-center gap-2 rounded-md border bg-card pl-4',
          invalid ? 'border-live' : 'border-input',
        )}
      >
        {glyph ? <Icon as={glyph} size={18} className="text-muted-foreground" /> : null}
        <TextInput
          aria-labelledby={labelId}
          accessibilityLabel={label}
          secureTextEntry={secureTextEntry && !revealed}
          className="h-12 flex-1 font-sans text-md text-foreground placeholder:text-muted-foreground"
          {...input}
        />
        {secureTextEntry ? (
          <Pressable
            onPress={() => setRevealed((on) => !on)}
            accessibilityRole="button"
            accessibilityLabel={t(revealed ? 'web.auth.hidePassword' : 'web.auth.showPassword')}
            className="h-12 w-12 items-center justify-center rounded-md active:bg-muted"
          >
            <Icon as={revealed ? EyeOff : Eye} size={18} className="text-muted-foreground" />
          </Pressable>
        ) : (
          <View className="w-2" />
        )}
      </View>
      {requirement ? (
        <View
          className="flex-row items-center gap-2"
          accessible
          accessibilityRole="checkbox"
          accessibilityState={{ checked: met }}
        >
          <Icon
            as={Check}
            size={14}
            className={met ? 'text-foreground' : 'text-muted-foreground'}
          />
          <Text className={cn('text-sm', met ? 'text-foreground' : 'text-muted-foreground')}>
            {requirement.text}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
