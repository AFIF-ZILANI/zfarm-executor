import { useCallback, useEffect, useRef } from 'react';
import type { ComponentProps, ComponentRef, ReactNode } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, StyleSheet, View, type ScrollView } from 'react-native';
import { useIsFocused } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ErrorFields, type FieldView } from '@/components/ui/field-error';
import { Screen } from '@/components/ui/screen';
import { Hero } from '@/components/ui/hero';
import { HeroButton } from '@/components/ui/page';
import { AppText } from '@/components/ui/text';
import { WithSubmitBar, type SubmitBarProps } from '@/components/ui/submit-bar';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { ask } from '@/lib/ask';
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
  /** After a save that keeps the form open, stay where it is instead of going back to the top. */
  keepScroll?: boolean;
  /** From useProblems: goes up each time Save was refused, which scrolls to the first field with an error. */
  attempt?: number;
};

/** Left above the first field with an error: the header's round corners and the name of its card. */
const ERROR_ROOM = 120;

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
export function FormScreen({ title, hint, children, submit, leading = 'close', dirty, onLeave, keepScroll, attempt = 0 }: FormScreenProps) {
  const focused = useIsFocused();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const body = useRef<FieldView>(null);
  const wrong = useRef(new Set<FieldView>());
  const register = useCallback((field: FieldView) => {
    const fields = wrong.current;
    fields.add(field);
    return () => {
      fields.delete(field);
    };
  }, []);

  // Fields register in their own effects, which run before this one: the marks of this very try are all in.
  useEffect(() => {
    const content = body.current;
    if (attempt === 0 || !content || wrong.current.size === 0) return;
    let top = Infinity;
    for (const field of wrong.current) field.measureLayout(content, (_x, y) => (top = Math.min(top, y)));
    if (Number.isFinite(top)) scroll.current?.scrollTo({ y: Math.max(0, top - ERROR_ROOM), animated: true });
  }, [attempt]);

  // The tick went away and the screen is still here: the form is empty again, so start it from the top.
  const done = !!submit?.saving?.done;
  const wasDone = useRef(false);
  useEffect(() => {
    if (wasDone.current && !done && !keepScroll) scroll.current?.scrollTo({ y: 0, animated: true });
    wasDone.current = done;
  }, [done, keepScroll]);

  const close = () => {
    // Already being saved: "Nothing has been saved" would be wrong. Still a way out if a request hangs offline.
    if (submit?.saving) {
      goBack();
      return;
    }
    if (onLeave) {
      onLeave();
      return;
    }
    if (!dirty) {
      goBack();
      return;
    }
    Keyboard.dismiss();
    ask('Discard this entry?', 'What you filled in will be lost. Nothing has been saved.', [
      { text: 'Discard', style: 'destructive', onPress: goBack },
      { text: 'Keep editing', style: 'cancel' },
    ]);
  };

  return (
    // Android is left alone here: the app is edge-to-edge, where "resize" no longer shrinks the window, so
    // app.json sets softwareKeyboardLayoutMode "pan" and Android slides the focused field above the keyboard.
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {focused ? <StatusBar style="light" /> : null}
      <WithSubmitBar bar={submit}>
        {/* The header stays put so ✕ is always in reach; the form scrolls under its round corners. */}
        <FormHeader title={title} leading={leading} onLeave={close} />

        <View style={styles.under}>
          <Screen edges={[]} scrollRef={scroll}>
            <View ref={body} style={styles.body}>
              {hint ? (
                <AppText variant="caption" color="muted">
                  {hint}
                </AppText>
              ) : null}
              <ErrorFields.Provider value={register}>{children}</ErrorFields.Provider>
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
