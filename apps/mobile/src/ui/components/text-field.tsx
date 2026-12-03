/**
 * A labelled text input with a real edge (design guidelines, "Control depth"): a
 * `card` fill, a hairline border and a soft recess under it. The edge turns to ink
 * while the field has focus. 16px text, so iOS does not zoom into it.
 */

import { useState } from 'react';
import { TextInput, View, type TextInputProps } from 'react-native';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';
import { useFieldRecess } from '@/ui/elevation';

interface TextFieldProps extends TextInputProps {
  label: string;
}

export function TextField({ label, style, className, onFocus, onBlur, ...input }: TextFieldProps) {
  const recess = useFieldRecess();
  const [focused, setFocused] = useState(false);
  return (
    <View className="gap-1">
      <Text className="text-sm font-medium text-muted-foreground">{label}</Text>
      <TextInput
        accessibilityLabel={label}
        className={cn(
          'min-h-12 rounded-md border bg-card px-4 py-2 font-sans text-md text-foreground placeholder:text-muted-foreground',
          focused ? 'border-foreground' : 'border-border',
          className,
        )}
        style={[recess, style]}
        onFocus={(event) => {
          setFocused(true);
          onFocus?.(event);
        }}
        onBlur={(event) => {
          setFocused(false);
          onBlur?.(event);
        }}
        {...input}
      />
    </View>
  );
}
