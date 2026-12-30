import { createContext, useContext } from 'react';
import { ScrollView, StyleSheet, View, type ScrollViewProps, type ViewProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Size, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** The tab bar floats over the page, so a tab's scrolling content ends this far above the bottom. 0 outside the tabs. */
export const TabBarSpace = createContext(0);
/** Gap under the floating bar, clear of the phone's own gesture bar or buttons. */
export const tabBarBottom = (insetBottom: number) => insetBottom + Spacing.sm;
export const tabBarSpace = (insetBottom: number) => tabBarBottom(insetBottom) + Size.tabBar + Spacing.md;

type ScreenProps = ViewProps & {
  /** false for a screen that manages its own scrolling (e.g. one with a
   *  sticky <SubmitBar/> that needs the list to scroll behind it). */
  scroll?: boolean;
  /** Reserve space at the bottom for a sticky <SubmitBar/>. A tabbed
   *  screen needs nothing here: TabBarSpace already clears the floating bar. */
  bottomInset?: number;
  /** Screens that render their own <Header> opt out of the top safe-area
   *  inset, since the header takes it instead. */
  edges?: ('top' | 'bottom')[];
  /** Pull-to-refresh for a scrolling screen (a <RefreshControl/>). Ignored when `scroll` is false. */
  refreshControl?: ScrollViewProps['refreshControl'];
};

/** Ground fill, 16dp horizontal padding — the shell every screen is built on.
 *  docs/design.md §4.3. */
export function Screen({
  children,
  style,
  scroll = true,
  bottomInset = 0,
  edges = ['top'],
  refreshControl,
  ...rest
}: ScreenProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const tabSpace = useContext(TabBarSpace);
  const Container = scroll ? ScrollView : View;

  return (
    // Padding from the insets hook, not <SafeAreaView>: that one measures after the first frame, so a tab opened for
    // the first time jumped down while it was still sliding in.
    <View
      style={[
        styles.safeArea,
        { backgroundColor: theme.ground },
        edges.includes('top') && { paddingTop: insets.top },
        edges.includes('bottom') && { paddingBottom: insets.bottom },
      ]}
    >
      <Container
        style={scroll ? undefined : [styles.body, style]}
        contentContainerStyle={
          scroll ? [styles.bodyScroll, { paddingBottom: bottomInset + tabSpace + Spacing.xxl }, style] : undefined
        }
        showsVerticalScrollIndicator={false}
        {...(scroll ? { refreshControl } : {})}
        {...rest}
      >
        {children}
      </Container>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  body: { flex: 1, paddingHorizontal: Spacing.xl },
  bodyScroll: { paddingHorizontal: Spacing.xl },
});
