import { useEffect, useMemo, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, {
  Easing,
  Extrapolation,
  FadeIn,
  interpolate,
  LayoutAnimationConfig,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";
import { router, usePathname, type Href } from "expo-router";
import * as Haptics from "expo-haptics";

import { Glass } from "@/components/ui/glass";
import { Icon } from "@/components/ui/icon";
import { tabBarSpace } from "@/components/ui/screen";
import { SegmentedToggle } from "@/components/ui/segmented-toggle";
import { AppText } from "@/components/ui/text";
import { Radius, Size, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { buildLauncher, type LauncherItem } from "@/lib/launcher";
import { useSession } from "@/lib/session";
import { can } from "@/lib/permissions";

type LogSheetProps = { open: boolean; onClose: () => void };

const COLUMNS = 3;
const PANEL_RADIUS = 28;
const GROW = { damping: 20, stiffness: 240, mass: 0.8 };
const SHRINK = { duration: 280, easing: Easing.inOut(Easing.cubic) };
/** Switching groups: the panel glides to its new height while the new buttons fade in. */
const RESIZE = { duration: 280, easing: Easing.out(Easing.cubic) };
/** From the panel's bottom edge down to the middle of the plus button. */
const TO_PLUS = Spacing.sm + Size.tabBar / 2;

/**
 * Opened by the tab bar's centre button: a glass panel that grows out of the plus and shrinks back into it. It is
 * drawn over the tabs rather than in a Modal, because glass can only blur its own window; the tabs layout handles
 * Android's Back. docs/navigation-redesign-design.md.
 */
export function LogSheet({ open, onClose }: LogSheetProps) {
  const insets = useSafeAreaInsets();
  const progress = useSharedValue(0);
  // Stays mounted while it shrinks, then goes.
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);

  useEffect(() => {
    progress.set(
      open
        ? withSpring(1, GROW)
        : withTiming(0, SHRINK, (finished) => {
            // Not finished = opened again halfway: leave it up.
            if (finished) scheduleOnRN(setMounted, false);
          }),
    );
  }, [open, progress]);

  const dim = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 1], [0, 1], Extrapolation.CLAMP),
  }));
  const grow = useAnimatedStyle(() => ({
    opacity: interpolate(
      progress.value,
      [0, 0.35],
      [0, 1],
      Extrapolation.CLAMP,
    ),
    transform: [
      {
        translateY: interpolate(
          progress.value,
          [0, 1],
          [TO_PLUS, 0],
          Extrapolation.CLAMP,
        ),
      },
      { scale: interpolate(progress.value, [0, 1], [0.08, 1]) },
    ],
  }));

  if (!mounted) return null;

  const bottom = tabBarSpace(insets.bottom) - Spacing.sm;
  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents={open ? "auto" : "none"}
      accessibilityViewIsModal={open}
    >
      <Animated.View style={[StyleSheet.absoluteFill, dim]}>
        <Pressable
          style={styles.backdrop}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close quick actions"
        />
      </Animated.View>
      <Animated.View style={[styles.sheet, { bottom }, grow]}>
        <Panel onClose={onClose} bottom={bottom} />
      </Animated.View>
    </View>
  );
}

/**
 * One group at a time (Record, Stock and, for managers, Manage) so the menu stays short; it opens on Record, the
 * daily work. The switch sits at the bottom, by the thumb, where it doesn't move as groups differ in height. What
 * each role may launch is decided by `buildLauncher`, a tested pure function. Reads the current house from the
 * pathname so every house-scoped action carries `?house_id=` when opened from a house screen.
 */
function Panel({ onClose, bottom }: { onClose: () => void; bottom: number }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const pathname = usePathname();
  const { employee } = useSession();
  const isManager = can(employee?.role, "assign_task");

  const houseId = useMemo(
    () => /^\/houses\/([^/]+)$/.exec(pathname)?.[1] ?? null,
    [pathname],
  );
  const groups = useMemo(
    () => buildLauncher(isManager, houseId),
    [isManager, houseId],
  );
  const [title, setTitle] = useState(groups[0].title);
  const items = (groups.find((g) => g.title === title) ?? groups[0]).items;

  // Null until the first group is measured, so the panel opens at its natural height.
  const listHeight = useSharedValue<number | null>(null);
  const resize = useAnimatedStyle(() =>
    listHeight.value === null ? {} : { height: listHeight.value },
  );
  const onMeasured = (_: number, h: number) =>
    listHeight.set(listHeight.get() === null ? h : withTiming(h, RESIZE));

  const go = (item: LauncherItem) => {
    void Haptics.selectionAsync().catch(() => {});
    onClose();
    router.push(item.path as Href);
  };

  return (
    <Glass tone="sheet" radius={PANEL_RADIUS}>
      {/* Clips the list to the panel's corners; the glass itself can't, or it would lose its shadow. */}
      <View
        style={[
          styles.clip,
          { maxHeight: height - insets.top - bottom - Spacing.md },
        ]}
      >
        <View style={styles.titleRow}>
          <AppText variant="h2">Quick actions</AppText>
          {houseId ? (
            <AppText variant="caption">For the house you&apos;re in</AppText>
          ) : null}
        </View>

        <Animated.View style={[styles.list, resize]}>
          <ScrollView
            bounces={false}
            onContentSizeChange={onMeasured}
            showsVerticalScrollIndicator={false}
          >
            <LayoutAnimationConfig skipEntering>
              <Animated.View
                key={title}
                entering={FadeIn.duration(180).withInitialValues({ opacity: 0.4 })}
                style={styles.body}
              >
                {Array.from(
                  { length: Math.ceil(items.length / COLUMNS) },
                  (_, r) => (
                    <View key={r} style={styles.row}>
                      {Array.from({ length: COLUMNS }, (_, c) => {
                        const item = items[r * COLUMNS + c];
                        // An empty cell keeps the last row's buttons the same width as the rest.
                        if (!item) return <View key={c} style={styles.cell} />;
                        return (
                          <Pressable
                            key={item.label}
                            onPress={() => go(item)}
                            accessibilityRole="button"
                            accessibilityLabel={`${item.label}. ${item.description}`}
                            style={({ pressed }) => [
                              styles.cell,
                              pressed && {
                                opacity: 0.6,
                                transform: [{ scale: 0.95 }],
                              },
                            ]}
                          >
                            <View
                              style={[
                                styles.icon,
                                { backgroundColor: theme.primarySoft },
                              ]}
                            >
                              <Icon
                                name={item.icon}
                                size={24}
                                color="primary"
                              />
                            </View>
                            <AppText
                              variant="caption"
                              color="menuLabel"
                              numberOfLines={2}
                              maxFontSizeMultiplier={1.2}
                              style={styles.label}
                            >
                              {item.label}
                            </AppText>
                          </Pressable>
                        );
                      })}
                    </View>
                  ),
                )}
              </Animated.View>
            </LayoutAnimationConfig>
          </ScrollView>
        </Animated.View>

        <View style={styles.switch}>
          <SegmentedToggle
            options={groups.map((g) => ({ value: g.title, label: g.title }))}
            value={title}
            onChange={setTitle}
            height={48}
          />
        </View>
      </View>
    </Glass>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(12,24,42,0.36)" },
  sheet: {
    position: "absolute",
    left: Spacing.md,
    right: Spacing.md,
    transformOrigin: "50% 100%",
  },
  clip: { borderRadius: PANEL_RADIUS, overflow: "hidden" },
  titleRow: {
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.sm,
  },
  list: { flexShrink: 1, overflow: "hidden" },
  body: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.sm,
    gap: Spacing.md,
  },
  row: { flexDirection: "row" },
  cell: {
    flex: 1,
    alignItems: "center",
    gap: Spacing.sm,
    paddingHorizontal: Spacing.xs,
  },
  icon: {
    width: 56,
    height: 56,
    borderRadius: Radius.card,
    alignItems: "center",
    justifyContent: "center",
  },
  label: { textAlign: "center" },
  switch: { padding: Spacing.md, paddingTop: Spacing.sm },
});
