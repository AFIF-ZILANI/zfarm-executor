import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { BottomTabBarProps } from 'expo-router/tabs';

import { Glass } from '@/components/ui/glass';
import { tabBarBottom } from '@/components/ui/screen';
import { AppText } from '@/components/ui/text';
import { Radius, Size, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';

/**
 * The four slots, in fixed order, identical for every role — docs/navigation-redesign-design.md.
 * The centre button opens the Log launcher rather than navigating. What differs by role
 * is only what the launcher and Home offer, never the bar.
 */
// Five equal cells; the centre action takes the middle one so the indicator maths stays trivial.
const CELL_OF_SLOT = [0, 1, 3, 4];

type Glyph = keyof typeof Ionicons.glyphMap;

const SLOTS: { route: string; label: string; icon: Glyph; iconActive: Glyph }[] = [
  { route: 'index', label: 'Home', icon: 'home-outline', iconActive: 'home' },
  { route: 'tasks', label: 'Tasks', icon: 'checkmark-circle-outline', iconActive: 'checkmark-circle' },
  { route: 'performance', label: 'Points', icon: 'stats-chart-outline', iconActive: 'stats-chart' },
  { route: 'profile', label: 'Profile', icon: 'person-outline', iconActive: 'person' },
];

/** Routes that live under a tab but are not a tab themselves, and which tab should look active
 *  while you are on them. Team is reached from Home's card and the launcher. */
const ACTIVE_ALIAS: Record<string, string> = { team: 'index', houses: 'index', stock: 'index' };

const SPRING = { damping: 18, stiffness: 260, mass: 0.6 };
/** Room between the glass edge and the sliding highlight. */
const INSET = 6;

// ponytail: haptics fail silently (Low Power Mode, no hardware) — never block navigation on them.
const tick = () => void Haptics.selectionAsync().catch(() => {});

/** Scales down while held, springs back on release. */
function usePressScale(to = 0.9) {
  const scale = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return {
    style,
    onPressIn: () => scale.set(withSpring(to, SPRING)),
    onPressOut: () => scale.set(withSpring(1, SPRING)),
  };
}

function TabButton({ slot, focused, onPress }: { slot: (typeof SLOTS)[number]; focused: boolean; onPress: () => void }) {
  const theme = useTheme();
  const press = usePressScale(0.88);
  // The chosen tab's icon lifts a little as the highlight arrives.
  const lift = useAnimatedStyle(() => ({
    transform: [{ translateY: withSpring(focused ? -2 : 0, SPRING) }, { scale: withSpring(focused ? 1.08 : 1, SPRING) }],
  }));
  return (
    <Pressable
      onPress={onPress}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={slot.label}
      style={styles.cell}
    >
      <Animated.View style={[styles.tab, press.style]}>
        <Animated.View style={lift}>
          <Ionicons name={focused ? slot.iconActive : slot.icon} size={24} color={focused ? theme.primary : theme.ink} />
        </Animated.View>
        <AppText variant="tab" color={focused ? 'primary' : 'ink'} numberOfLines={1} maxFontSizeMultiplier={1.2}>
          {slot.label}
        </AppText>
      </Animated.View>
    </Pressable>
  );
}

type TabBarProps = BottomTabBarProps & {
  /** Opens or closes the log launcher. The centre button is not a route. */
  logOpen: boolean;
  onLogPress: () => void;
  /** A tab was pressed: the launcher closes if it was open. */
  onNavigate: () => void;
};

export function TabBar({ state, emitter, navigateToTab, logOpen, onLogPress, onNavigate }: TabBarProps) {
  const theme = useTheme();
  const dark = useColorScheme() === 'dark';
  const insets = useSafeAreaInsets();
  const [width, setWidth] = useState(0);
  const centre = usePressScale(0.92);

  const current = state.routes[state.index]?.name;
  const activeRoute = (current && ACTIVE_ALIAS[current]) ?? current;
  const activeSlot = SLOTS.findIndex((s) => s.route === activeRoute);

  // A highlight fills the active cell and slides to the next one; hidden when no tab is active.
  const cellWidth = Math.max(0, width - INSET * 2) / 5;
  const indicator = useAnimatedStyle(() => ({
    opacity: withTiming(activeSlot === -1 ? 0 : 1, { duration: 150 }),
    transform: [{ translateX: withSpring(cellWidth * CELL_OF_SLOT[Math.max(activeSlot, 0)], SPRING) }],
  }));
  // Plus turns into a cross while its menu is open.
  const turn = useAnimatedStyle(() => ({ transform: [{ rotate: withSpring(logOpen ? '135deg' : '0deg', SPRING) }] }));

  const renderSlot = (slot: (typeof SLOTS)[number]) => {
    const route = state.routes.find((r) => r.name === slot.route);
    if (!route) return <View key={slot.route} style={styles.cell} />;

    const onPress = () => {
      const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
      if (event.defaultPrevented) return;
      onNavigate();
      if (activeRoute !== slot.route) tick();
      // Pressing the focused tab pops its stack to the root; from a hidden tab (Team) it goes home.
      navigateToTab(route.key);
    };

    return <TabButton key={slot.route} slot={slot} focused={activeRoute === slot.route} onPress={onPress} />;
  };

  return (
    <Glass tone="panel" radius={BAR_RADIUS} style={[styles.bar, { bottom: tabBarBottom(insets.bottom) }]}>
      <View style={styles.cells} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {width > 0 ? (
          <Animated.View
            style={[
              styles.indicator,
              { width: cellWidth, backgroundColor: dark ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.78)' },
              indicator,
            ]}
          />
        ) : null}

        {SLOTS.slice(0, 2).map(renderSlot)}

        <View style={styles.cell}>
          <Pressable
            onPress={() => {
              tick();
              onLogPress();
            }}
            onPressIn={centre.onPressIn}
            onPressOut={centre.onPressOut}
            accessibilityRole="button"
            accessibilityLabel={logOpen ? 'Close quick actions' : 'Quick actions'}
            accessibilityState={{ expanded: logOpen }}
            hitSlop={8}
          >
            <Animated.View style={[styles.centre, { backgroundColor: theme.primary }, centre.style]}>
              <Animated.View style={turn}>
                <Ionicons name="add" size={30} color={theme.onPrimary} />
              </Animated.View>
            </Animated.View>
          </Pressable>
        </View>

        {SLOTS.slice(2).map(renderSlot)}
      </View>
    </Glass>
  );
}

const BAR_RADIUS = 28;

const styles = StyleSheet.create({
  bar: { position: 'absolute', left: Spacing.md, right: Spacing.md, height: Size.tabBar },
  cells: { flex: 1, flexDirection: 'row', paddingHorizontal: INSET },
  cell: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  tab: { alignItems: 'center', gap: 2 },
  indicator: {
    position: 'absolute',
    top: INSET,
    bottom: INSET,
    left: INSET,
    borderRadius: BAR_RADIUS - INSET,
  },
  centre: {
    width: Size.tabCentre,
    height: Size.tabCentre,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
