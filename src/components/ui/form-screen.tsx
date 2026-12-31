import { useState } from 'react';
import type { ComponentProps, ComponentRef, ReactNode, Ref } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, StyleSheet, View, type ScrollView } from 'react-native';
import { useIsFocused } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SheetModal } from '@/components/price-sheet';
import { Button } from '@/components/ui/button';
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
  /** Replaces the default close, for a screen with its own question before leaving. */
  onLeave?: () => void;
  /** Turns the bar's blur off. See WithSubmitBar. */
  solid?: boolean;
  scrollRef?: Ref<ComponentRef<typeof ScrollView>>;
};

/** Back or ✕ and the title, on the blue header. */
export function HeroTitle({
  title,
  subtitle,
  leading,
  leadingLabel,
  onLeave,
  action,
}: {
  title: string;
  subtitle?: string;
  leading: 'back' | 'close';
  /** What a screen reader says for the button, when "Back" or "Close" isn't enough. */
  leadingLabel?: string;
  onLeave: () => void;
  /** One more button, at the right end. */
  action?: ReactNode;
}) {
  return (
    <View style={styles.row}>
      <HeroButton
        icon={leading === 'back' ? 'chevron-left' : 'x'}
        label={leadingLabel ?? (leading === 'back' ? 'Back' : 'Close')}
        onPress={onLeave}
      />
      <View style={styles.flex}>
        <AppText variant="h1" color="onHero">
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="caption" color="onHero">
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {action}
    </View>
  );
}

/** The fixed blue header of a form or a scanner. What comes after it starts `Radius.sheet` higher, so it shows
 *  under the round corners. */
export function FormHeader(props: ComponentProps<typeof HeroTitle>) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.header}>
      <View style={{ height: insets.top, backgroundColor: theme.hero }} />
      <Hero compact>
        <HeroTitle {...props} />
      </Hero>
    </View>
  );
}

/**
 * The shared spine every log and manager form is built on: close header,
 * scrolling body, glass Save bar. The tab bar is hidden on these routes,
 * so the submit bar owns the bottom. docs/layout/07-log-mortality.md.
 */
export function FormScreen({ title, hint, children, submit, leading = 'close', dirty, onLeave, solid, scrollRef }: FormScreenProps) {
  const focused = useIsFocused();
  const [discarding, setDiscarding] = useState(false);

  const close = () => {
    if (onLeave) {
      onLeave();
      return;
    }
    if (!dirty) {
      goBack();
      return;
    }
    Keyboard.dismiss();
    setDiscarding(true);
  };

  return (
    // Android is left alone here: the app is edge-to-edge, where "resize" no longer shrinks the window, so
    // app.json sets softwareKeyboardLayoutMode "pan" and Android slides the focused field above the keyboard.
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {focused ? <StatusBar style="light" /> : null}
      <WithSubmitBar bar={submit} solid={solid}>
        {/* The header stays put so ✕ is always in reach; the form scrolls under its round corners. */}
        <FormHeader title={title} leading={leading} onLeave={close} />

        <View style={styles.under}>
          <Screen edges={[]} scrollRef={scrollRef}>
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

      <SheetModal visible={discarding} onClose={() => setDiscarding(false)}>
        <View style={styles.sheet}>
          <View>
            <AppText variant="h2">Discard this entry?</AppText>
            <AppText variant="body" color="muted">
              What you filled in will be lost. Nothing has been saved.
            </AppText>
          </View>
          <View style={styles.actions}>
            <Button
              label="Discard"
              variant="destructive"
              onPress={() => {
                setDiscarding(false);
                goBack();
              }}
            />
            <Button label="Keep editing" variant="ghost" onPress={() => setDiscarding(false)} block />
          </View>
        </View>
      </SheetModal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { zIndex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  sheet: { gap: Spacing.xxl },
  actions: { gap: Spacing.sm },
  under: { flex: 1, marginTop: -Radius.sheet },
  body: { gap: Spacing.md, paddingTop: Radius.sheet + Spacing.lg },
});
