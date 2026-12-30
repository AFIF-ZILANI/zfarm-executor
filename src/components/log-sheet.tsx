import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOut, FadeOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, usePathname, type Href } from 'expo-router';
import * as Haptics from 'expo-haptics';

import { Glass } from '@/components/ui/glass';
import { Icon } from '@/components/ui/icon';
import { tabBarSpace } from '@/components/ui/screen';
import { AppText } from '@/components/ui/text';
import { Radius, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import { buildLauncher, type LauncherItem } from '@/lib/launcher';
import { useSession } from '@/lib/session';
import { can } from '@/lib/permissions';

type LogSheetProps = { open: boolean; onClose: () => void };

const COLUMNS = 3;

/**
 * Opened by the tab bar's centre button: Record, Stock and (managers only) Manage, as a glass panel of big buttons
 * that springs up from the bar. What each role may launch is decided by `buildLauncher`, a tested pure function.
 * Reads the current house from the pathname so every house-scoped action carries `?house_id=` when opened from a
 * house screen. It is drawn over the tabs rather than in a Modal, because glass can only blur its own window; the
 * tabs layout handles Android's Back. docs/navigation-redesign-design.md.
 */
export function LogSheet({ open, onClose }: LogSheetProps) {
  const theme = useTheme();
  const dark = useColorScheme() === 'dark';
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const pathname = usePathname();
  const { employee } = useSession();
  const isManager = can(employee?.role, 'assign_task');

  const houseId = useMemo(() => /^\/houses\/([^/]+)$/.exec(pathname)?.[1] ?? null, [pathname]);
  const groups = useMemo(() => buildLauncher(isManager, houseId), [isManager, houseId]);

  const go = (item: LauncherItem) => {
    void Haptics.selectionAsync().catch(() => {});
    onClose();
    router.push(item.path as Href);
  };

  if (!open) return null;

  const bottom = tabBarSpace(insets.bottom) - Spacing.sm;

  return (
    <View style={StyleSheet.absoluteFill} accessibilityViewIsModal>
      <Animated.View entering={FadeIn.duration(200)} exiting={FadeOut.duration(160)} style={StyleSheet.absoluteFill}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close quick actions" />
      </Animated.View>

      <Animated.View
        entering={FadeInDown.springify().damping(18).stiffness(260).mass(0.6)}
        exiting={FadeOutDown.duration(160)}
        style={[styles.sheet, { bottom }]}
      >
        <Glass tone="sheet" radius={28} style={{ maxHeight: height - insets.top - bottom - Spacing.md }}>
          <View style={styles.titleRow}>
            <AppText variant="h2">Quick actions</AppText>
            {houseId ? <AppText variant="caption">For the house you&apos;re in</AppText> : null}
          </View>

          <ScrollView bounces={false} contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
            {groups.map((group) => (
              <View key={group.title} style={styles.group}>
                <AppText variant="eyebrow">{group.title}</AppText>
                {Array.from({ length: Math.ceil(group.items.length / COLUMNS) }, (_, r) => (
                  <View key={r} style={styles.row}>
                    {Array.from({ length: COLUMNS }, (_, c) => {
                      const item = group.items[r * COLUMNS + c];
                      // An empty cell keeps the last row's buttons the same width as the rest.
                      if (!item) return <View key={c} style={styles.empty} />;
                      return (
                        <Pressable
                          key={item.label}
                          onPress={() => go(item)}
                          accessibilityRole="button"
                          accessibilityLabel={`${item.label}. ${item.description}`}
                          style={({ pressed }) => [
                            styles.tile,
                            { backgroundColor: dark ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0.78)' },
                            pressed && { backgroundColor: theme.surface, transform: [{ scale: 0.96 }] },
                          ]}
                        >
                          <Icon name={item.icon} size={24} color="primary" />
                          <AppText variant="eyebrow" numberOfLines={2} maxFontSizeMultiplier={1.2} style={styles.tileLabel}>
                            {item.label}
                          </AppText>
                        </Pressable>
                      );
                    })}
                  </View>
                ))}
              </View>
            ))}
          </ScrollView>
        </Glass>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  empty: { flex: 1, paddingHorizontal: Spacing.xs },
  backdrop: { flex: 1, backgroundColor: 'rgba(12,24,42,0.36)' },
  sheet: { position: 'absolute', left: Spacing.md, right: Spacing.md },
  titleRow: { paddingHorizontal: Spacing.md, paddingTop: Spacing.md, paddingBottom: Spacing.sm },
  body: { paddingHorizontal: Spacing.md, paddingBottom: Spacing.md, gap: Spacing.md },
  group: { gap: Spacing.sm },
  row: { flexDirection: 'row', gap: Spacing.sm },
  tile: {
    flex: 1,
    minHeight: 88,
    borderRadius: Radius.card,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xs,
    paddingHorizontal: Spacing.xs,
    paddingVertical: Spacing.sm,
  },
  tileLabel: { textAlign: 'center' },
});
