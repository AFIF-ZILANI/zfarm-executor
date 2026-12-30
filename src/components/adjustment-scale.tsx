/** @jsxImportSource nativewind */
import { useState } from 'react';
import { Text, View } from 'react-native';
import Animated, { useAnimatedStyle, withSpring } from 'react-native-reanimated';

import { useTheme } from '@/hooks/use-theme';
import { ADJUST_MAX, ADJUST_MIN, ZERO_POSITION, scalePosition } from '@/lib/performance-view';

const MARKER = 24;
const SPRING = { damping: 18, stiffness: 220, mass: 0.7 };

/**
 * Where this month's points land on the pay band: −10% at the left end, +20% at the right, zero a third of
 * the way in. The band is the reason a point is worth what it is -- the floor is easier to reach than the
 * ceiling -- and a worker sees it at a glance instead of working it out from a percentage.
 * Drawn in white: it sits on the header's glass, where red and green are hard to read.
 */
export function AdjustmentScale({ points }: { points: number }) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);

  const pos = scalePosition(points);
  // The filled stretch runs from zero to the marker.
  const fillLeft = Math.min(pos, ZERO_POSITION) * width;
  const fillWidth = Math.abs(pos - ZERO_POSITION) * width;

  const marker = useAnimatedStyle(() => ({
    transform: [{ translateX: withSpring(pos * width - MARKER / 2, SPRING) }],
  }));

  return (
    <View
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      accessible
      accessibilityLabel={`Pay adjustment, from ${ADJUST_MIN} to plus ${ADJUST_MAX} percent`}
    >
      <View className="justify-center" style={{ height: MARKER }}>
        <View className="h-bar rounded-full bg-onHero/30" />
        <View className="absolute h-bar rounded-full bg-onHero" style={{ left: fillLeft, width: fillWidth }} />
        <View className="absolute h-4 bg-onHero" style={{ width: 2, left: ZERO_POSITION * width - 1 }} />
        <Animated.View
          style={[
            {
              position: 'absolute',
              left: 0,
              width: MARKER,
              height: MARKER,
              borderRadius: MARKER / 2,
              borderWidth: 4,
              backgroundColor: theme.hero,
              borderColor: theme.onHero,
            },
            marker,
          ]}
        />
      </View>
      <View className="mt-1 flex-row justify-between">
        <Text className="font-body text-caption text-onHero">{ADJUST_MIN}%</Text>
        <Text
          className="absolute text-center font-body text-caption text-onHero"
          style={{ width: 48, left: ZERO_POSITION * width - 24 }}
        >
          0%
        </Text>
        <Text className="font-body text-caption text-onHero">+{ADJUST_MAX}%</Text>
      </View>
    </View>
  );
}
