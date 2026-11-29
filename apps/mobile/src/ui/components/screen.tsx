/**
 * The page a screen sits on: the `background` ground, safe areas, and a keyboard
 * that pushes the content up rather than covering the field being typed in.
 *
 * Content is padded by the page gutter (16) and spaced by `md`. `scroll` gives a
 * ScrollView whose taps reach a button while the keyboard is open.
 */

import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { cn } from '@/lib/utils';

interface ScreenProps {
  children: ReactNode;
  scroll?: boolean;
  centered?: boolean;
  edges?: Edge[];
}

const FILL = { flex: 1 } as const;

export function Screen({ children, scroll = true, centered = false, edges }: ScreenProps) {
  const content = cn('grow gap-4 px-4 py-4', centered && 'justify-center');
  const body = scroll ? (
    <ScrollView contentContainerClassName={content} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  ) : (
    <View className={cn('flex-1', content)}>{children}</View>
  );

  return (
    <View className="flex-1 bg-background">
      <SafeAreaView edges={edges} style={FILL}>
        <KeyboardAvoidingView style={FILL} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          {body}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}
