import { useEffect, useState, type ReactNode } from 'react';
import { BackHandler, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Tabs } from 'expo-router';

import { LogSheet } from '@/components/log-sheet';
import { TabBarSpace, tabBarSpace } from '@/components/ui/screen';
import { TabBar } from '@/components/ui/tab-bar';
import { useTheme } from '@/hooks/use-theme';

/** One tab's content, with room left under it for the floating bar. */
function TabScene({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: theme.ground }}>
      <TabBarSpace.Provider value={tabBarSpace(insets.bottom)}>{children}</TabBarSpace.Provider>
    </View>
  );
}

/**
 * The floating tab bar: Home · Tasks · [+] · Points · Profile, identical for every role.
 * Houses, Stock and Team are routes inside the tabs but never tabs: Houses from Home's card,
 * Stock from the launcher, Team from Home's Team card and the launcher's Manage group.
 */
export default function TabsLayout() {
  const [logOpen, setLogOpen] = useState(false);
  const reduceMotion = useReducedMotion();

  // The menu isn't a Modal (the tab bar stays usable under it), so Android's Back has to be told to close it.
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
      screenLayout={({ children }) => <TabScene>{children}</TabScene>}
      tabBar={(props) => (
        <>
          <LogSheet open={logOpen} onClose={() => setLogOpen(false)} />
          <TabBar
            {...props}
            logOpen={logOpen}
            onLogPress={() => setLogOpen((o) => !o)}
            onNavigate={() => setLogOpen(false)}
          />
        </>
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
