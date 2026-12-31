import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import Constants from 'expo-constants';
import { StatusBar } from 'expo-status-bar';

import { FormCard } from '@/components/ui/form-card';
import { Hero } from '@/components/ui/hero';
import { AppText } from '@/components/ui/text';
import { Icon, type IconName } from '@/components/ui/icon';
import { Radius, Spacing, type ThemeColor } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';

const MARK = {
  light: require('../../assets/brand/ios/splash/SplashLogo-light.png'),
  dark: require('../../assets/brand/ios/splash/SplashLogo-dark.png'),
};

/**
 * The frame for the signed-out screens (sign in, and the forced password change after a temporary one): the
 * brand and the title on the blue header, the form in a card, and a quiet footer with the version.
 * Same Z and the same black/white as the app icon and splash, so opening the app reads as one thing.
 */
export function AuthShell({
  title,
  intro,
  children,
  footer,
}: {
  title: string;
  intro?: string;
  children: ReactNode;
  /** Under the form, above the version line: help text or a secondary action. */
  footer?: ReactNode;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';

  return (
    <View style={[styles.flex, { backgroundColor: theme.ground }]}>
      <StatusBar style="light" />
      <View style={{ height: insets.top, backgroundColor: theme.hero }} />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={[styles.page, { paddingBottom: insets.bottom + Spacing.md }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Hero>
            <View style={styles.brand}>
              <View style={[styles.mark, { backgroundColor: theme.surface }]}>
                <Image source={MARK[scheme]} style={styles.markImage} contentFit="contain" accessibilityIgnoresInvertColors />
              </View>
              <View style={styles.flex}>
                <AppText variant="bodyStrong" color="onHero">
                  ZFarm Executor
                </AppText>
                <AppText variant="caption" color="onHero">
                  ZeroD Farms
                </AppText>
              </View>
            </View>
            <AppText variant="h1" color="onHero">
              {title}
            </AppText>
            {intro ? (
              <AppText variant="body" color="onHero" style={styles.intro}>
                {intro}
              </AppText>
            ) : null}
          </Hero>

          <View style={styles.body}>
            <FormCard>{children}</FormCard>
          </View>

          <View style={styles.footer}>
            {footer}
            <AppText variant="caption" color="muted" style={styles.centre}>
              Version {Constants.expoConfig?.version ?? ''}
            </AppText>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

/** One message above the submit button: why the last try failed, or what happened to the session. */
export function AuthNotice({ tone, icon, children }: { tone: 'critical' | 'warning'; icon: IconName; children: ReactNode }) {
  const theme = useTheme();
  const fill: ThemeColor = tone === 'critical' ? 'tintRed' : 'tintAmber';
  return (
    <View accessibilityRole="alert" style={[styles.notice, { backgroundColor: theme[fill] }]}>
      <Icon name={icon} size={20} color={tone} />
      <AppText variant="label" style={styles.flex}>
        {children}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  page: { flexGrow: 1 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, marginBottom: Spacing.xxxl },
  mark: { width: 56, height: 56, borderRadius: Radius.control, alignItems: 'center', justifyContent: 'center' },
  markImage: { width: 32, height: 32 },
  intro: { marginTop: Spacing.xs },
  body: { flex: 1, paddingHorizontal: Spacing.md, paddingVertical: Spacing.xxl },
  footer: { gap: Spacing.md, alignItems: 'center', paddingHorizontal: Spacing.md },
  centre: { textAlign: 'center' },
  notice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.md,
    borderRadius: Radius.control,
    padding: Spacing.md,
  },
});
