import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { BlurTargetView } from 'expo-blur';
import { Image } from 'expo-image';

import { GlassTarget, type GlassTargetView } from '@/components/ui/glass';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** The band at the top of a tab: deep navy with fine field rows, seen from above, which a <Glass tone="hero">
 *  inside it frosts. No gradients. */
export function Hero({ children, compact }: { children: ReactNode; compact?: boolean }) {
  const theme = useTheme();
  const [target, setTarget] = useState<GlassTargetView | null>(null);

  return (
    <View style={[styles.band, compact && styles.compact]}>
      <BlurTargetView ref={setTarget} style={StyleSheet.absoluteFill}>
        {/* The blur only sees the target's children, not its own background. */}
        <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.hero }]} />
        <Image
          source={require('../../../assets/images/field-rows.png')}
          style={[StyleSheet.absoluteFill, styles.rows]}
          contentFit="cover"
          accessible={false}
        />
      </BlurTargetView>
      <GlassTarget.Provider value={target}>{children}</GlassTarget.Provider>
    </View>
  );
}

const styles = StyleSheet.create({
  // A form's header: just the title, so it takes as little height as it can.
  compact: { paddingBottom: Spacing.md },
  rows: { opacity: 0.16 },
  band: {
    overflow: 'hidden',
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.xxl,
    borderBottomLeftRadius: Radius.sheet,
    borderBottomRightRadius: Radius.sheet,
  },
});
