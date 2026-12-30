import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { BlurTargetView } from 'expo-blur';

import { GlassTarget, type GlassTargetView } from '@/components/ui/glass';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** The blue band at the top of a tab. Two flat shapes sit behind it so a <Glass tone="hero"> on top has
 *  something to frost; no gradients. */
export function Hero({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const [target, setTarget] = useState<GlassTargetView | null>(null);

  return (
    <View style={styles.band}>
      <BlurTargetView ref={setTarget} style={StyleSheet.absoluteFill}>
        {/* The blur only sees the target's children, not its own background. */}
        <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.hero }]} />
        <View style={[styles.blue, { backgroundColor: theme.heroBlue }]} />
        <View style={[styles.teal, { backgroundColor: theme.heroTeal }]} />
      </BlurTargetView>
      <GlassTarget.Provider value={target}>{children}</GlassTarget.Provider>
    </View>
  );
}

const styles = StyleSheet.create({
  band: {
    overflow: 'hidden',
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.xxl,
    borderBottomLeftRadius: Radius.sheet,
    borderBottomRightRadius: Radius.sheet,
  },
  blue: { position: 'absolute', width: 240, height: 240, borderRadius: 120, right: -56, top: 24 },
  teal: { position: 'absolute', width: 176, height: 176, borderRadius: 88, left: -48, bottom: -72 },
});
