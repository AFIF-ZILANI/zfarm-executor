import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { BackHandler } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurTargetView } from 'expo-blur';
import { Tabs } from 'expo-router';

import { LogSheet } from '@/components/log-sheet';
import { GlassTarget, type GlassTargetView } from '@/components/ui/glass';
import { TabBarSpace, tabBarSpace } from '@/components/ui/screen';
import { TabBar } from '@/components/ui/tab-bar';
import { useTheme } from '@/hooks/use-theme';

/** One tab's content, marked as what the glass nav bar blurs, with room left under it for the floating bar. */
function TabScene({
  routeKey,
  onTarget,
  children,
}: {
  routeKey: string;
  onTarget: (key: string, node: GlassTargetView | null) => void;
  children: ReactNode;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const ref = useCallback((node: GlassTargetView | null) => onTarget(routeKey, node), [routeKey, onTarget]);
  return (
    <BlurTargetView ref={ref} style={{ flex: 1, backgroundColor: theme.ground }}>
      <TabBarSpace.Provider value={tabBarSpace(insets.bottom)}>{children}</TabBarSpace.Provider>
    </BlurTargetView>
  );
}

/**
 * The floating glass tab bar: Home · Tasks · [+] · Points · Profile, identical for every role.
 * Houses, Stock and Team are routes inside the tabs but never tabs: Houses from Home's card,
 * Stock from the launcher, Team from Home's Team card and the launcher's Manage group.
 */
export default function TabsLayout() {
  const [logOpen, setLogOpen] = useState(false);
  const reduceMotion = useReducedMotion();

  // Which view each tab draws into, so the bar always blurs the tab in front.
  const [targets, setTargets] = useState<Record<string, GlassTargetView | null>>({});
  const onTarget = useCallback(
    (key: string, node: GlassTargetView | null) => setTargets((t) => (t[key] === node ? t : { ...t, [key]: node })),
    [],
  );

  // The menu isn't a Modal (it blurs the page behind it), so Android's Back has to be told to close it.
  useEffect(() => {
    if (!logOpen) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setLogOpen(false);
      return true;
    });
    return () => sub.remove();
  }, [logOpen]);

  return (
    <Tabs
      screenOptions={{ headerShown: false, animation: reduceMotion ? 'none' : 'shift' }}
      screenLayout={({ route, children }) => (
        <TabScene routeKey={route.key} onTarget={onTarget}>
          {children}
        </TabScene>
      )}
      tabBar={(props) => (
        <GlassTarget.Provider value={targets[props.state.routes[props.state.index]?.key ?? ''] ?? null}>
          <LogSheet open={logOpen} onClose={() => setLogOpen(false)} />
          <TabBar
            {...props}
            logOpen={logOpen}
            onLogPress={() => setLogOpen((o) => !o)}
            onNavigate={() => setLogOpen(false)}
          />
        </GlassTarget.Provider>
      )}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="tasks" />
      <Tabs.Screen name="performance" />
      <Tabs.Screen name="profile" />
      {/* No `href: null` here: since expo-router 58 that marks a tab hidden, and a focused hidden
          tab is redirected straight back to Home -- so these screens could never open. TabBar only
          draws its own four SLOTS, so declaring them plainly still keeps them out of the bar. */}
      <Tabs.Screen name="houses" />
      <Tabs.Screen name="stock" />
      <Tabs.Screen name="team" />
    </Tabs>
  );
}
