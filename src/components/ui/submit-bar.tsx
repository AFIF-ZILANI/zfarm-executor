import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurTargetView } from 'expo-blur';

import { Button } from '@/components/ui/button';
import { Glass, GlassTarget, type GlassTargetView } from '@/components/ui/glass';
import { TabBarSpace, tabBarBottom } from '@/components/ui/screen';
import { AppText } from '@/components/ui/text';
import type { IconName } from '@/components/ui/icon';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { Saving } from '@/lib/use-save';

export type SubmitBarProps = {
  /** Carries the value it will write, e.g. "Record 12 deaths" — the button
   *  names the record, not a generic "Submit". docs/design.md §8. */
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  icon?: IconName;
  /** From useSave: takes over the button with "Saving…", then a tick. */
  saving?: Saving;
  /** A ghost action *above* the primary, never beside it — a mis-tap on a
   *  2-up bar is exactly the error being guarded against. */
  secondary?: { label: string; onPress: () => void; destructive?: boolean };
  /** What's still missing, shown over a disabled button so it never just sits grey ("Pick a house"). */
  reason?: string;
  /** Ends something that is running (stop a count): red. */
  destructive?: boolean;
};

/**
 * A screen with the Save bar: glass, floating at the thumb like the nav bar, with the screen scrolling behind it.
 * The bar has to be a sibling of what it blurs, so this wraps the screen. Its height goes out as TabBarSpace,
 * which <Screen> and <Page> already leave free under their content. No `bar`, no room taken.
 */
export function WithSubmitBar({
  bar,
  solid,
  children,
}: {
  bar?: SubmitBarProps;
  /** No blur, for a screen with live video: Android draws video outside the view tree, where a blur can black it out. */
  solid?: boolean;
  children: ReactNode;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [target, setTarget] = useState<GlassTargetView | null>(null);
  const [height, setHeight] = useState(0);
  const bottom = tabBarBottom(insets.bottom);

  const fill = [styles.flex, { backgroundColor: theme.ground }];
  const body = (
    <TabBarSpace.Provider value={bar ? bottom + height + Spacing.md : insets.bottom}>{children}</TabBarSpace.Provider>
  );

  return (
    <View style={styles.flex}>
      {solid ? (
        <View style={fill}>{body}</View>
      ) : (
        <BlurTargetView ref={setTarget} style={fill}>
          {body}
        </BlurTargetView>
      )}
      {bar ? (
        <GlassTarget.Provider value={solid ? null : target}>
          <View style={[styles.bar, { bottom }]} onLayout={(e) => setHeight(e.nativeEvent.layout.height)}>
            <SubmitBar {...bar} />
          </View>
        </GlassTarget.Provider>
      ) : null}
    </View>
  );
}

function SubmitBar({ label, onPress, disabled, loading, icon, saving, secondary, reason, destructive }: SubmitBarProps) {
  return (
    <Glass tone="panel" radius={Radius.sheet} style={styles.panel}>
      {secondary ? <Button variant="ghost" label={secondary.label} onPress={secondary.onPress} disabled={!!saving} block /> : null}
      {disabled && !loading && !saving && reason ? (
        <AppText variant="caption" color="menuLabel" style={styles.reason}>
          {reason}
        </AppText>
      ) : null}
      <Button
        variant={destructive ? 'destructive' : 'primary'}
        label={saving?.label ?? label}
        // Not `disabled` while the tick shows: that would grey it.
        onPress={saving ? () => {} : onPress}
        disabled={disabled && !saving}
        loading={saving ? !saving.done : loading}
        icon={saving?.done ? 'check' : icon}
      />
    </Glass>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bar: { position: 'absolute', left: Spacing.md, right: Spacing.md },
  panel: { padding: Spacing.sm, gap: Spacing.xs },
  reason: { textAlign: 'center', paddingTop: Spacing.xs },
});
