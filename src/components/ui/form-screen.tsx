import type { ReactNode } from 'react';
import { Alert, KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { useIsFocused } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Screen } from '@/components/ui/screen';
import { Hero } from '@/components/ui/hero';
import { HeroButton } from '@/components/ui/page';
import { AppText } from '@/components/ui/text';
import { WithSubmitBar, type SubmitBarProps } from '@/components/ui/submit-bar';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { goBack } from '@/lib/nav';

type FormScreenProps = {
  title: string;
  /** One line under the title saying what this records, so nobody has to guess. */
  hint?: string;
  children: ReactNode;
  /** Left out, the screen has no Save bar (a result with nothing left to do). */
  submit?: SubmitBarProps;
  /** A tool that saves nothing by itself goes `back`; a form `close`s, which says the entry is discarded. */
  leading?: 'back' | 'close';
  /** Set when any field has been touched — closing then confirms the discard.
   *  No dialog on an untouched form. docs/layout/07-log-mortality.md. */
  dirty?: boolean;
};

/**
 * The shared spine every log and manager form is built on: close header,
 * scrolling body, glass Save bar. The tab bar is hidden on these routes,
 * so the submit bar owns the bottom. docs/layout/07-log-mortality.md.
 */
export function FormScreen({ title, hint, children, submit, leading = 'close', dirty }: FormScreenProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();

  const close = () => {
    if (!dirty) {
      goBack();
      return;
    }
    Alert.alert('Discard this entry?', 'Nothing has been recorded yet.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => goBack() },
    ]);
  };

  return (
    // Android is left alone here: the app is edge-to-edge, where "resize" no longer shrinks the window, so
    // app.json sets softwareKeyboardLayoutMode "pan" and Android slides the focused field above the keyboard.
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {focused ? <StatusBar style="light" /> : null}
      <WithSubmitBar bar={submit}>
        {/* The header stays put so ✕ is always in reach; the form scrolls under its round corners. */}
        <View style={styles.header}>
          <View style={{ height: insets.top, backgroundColor: theme.hero }} />
          <Hero compact>
            <View style={styles.row}>
              <HeroButton
                icon={leading === 'back' ? 'chevron-left' : 'x'}
                label={leading === 'back' ? 'Back' : 'Close'}
                onPress={close}
              />
              <AppText variant="h1" color="onHero" style={styles.flex}>
                {title}
              </AppText>
            </View>
          </Hero>
        </View>

        <View style={styles.under}>
          <Screen edges={[]}>
            <View style={styles.body}>
              {hint ? (
                <AppText variant="caption" color="muted">
                  {hint}
                </AppText>
              ) : null}
              {children}
            </View>
          </Screen>
        </View>
      </WithSubmitBar>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { zIndex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  under: { flex: 1, marginTop: -Radius.sheet },
  body: { gap: Spacing.md, paddingTop: Radius.sheet + Spacing.lg },
});
