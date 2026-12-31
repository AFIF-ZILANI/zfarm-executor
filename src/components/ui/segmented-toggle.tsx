import { useState, type ComponentProps } from 'react';
import { Pressable, View, StyleSheet } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import Animated, { useAnimatedStyle, useDerivedValue, withTiming } from 'react-native-reanimated';

import { AppText } from '@/components/ui/text';
import { Radius, elevation, type ThemeColor } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';

const TRACK_PADDING = 3;

type Option<T extends string> = {
  value: T;
  /** Shown on the segment, or only read out by a screen reader when there is an `icon`. */
  label: string;
  /** In place of the words, for a choice everyone knows by its picture (sun, moon). */
  icon?: ComponentProps<typeof Ionicons>['name'];
  /** Fill for the active segment. Only for controls whose value *is* a status
   *  (the alert level on flag-stock); everything else stays neutral. */
  activeTint?: Extract<ThemeColor, 'tintGreen' | 'tintAmber' | 'tintRed' | 'tintBlue'>;
  activeColor?: ThemeColor;
};

type SegmentedToggleProps<T extends string> = {
  options: readonly Option<T>[];
  value: T;
  onChange: (value: T) => void;
  /** 48 for a consequential switch (treatment type, transfer reason); 44 for
   *  a filter. docs/layout/11-log-treatment.md. */
  height?: 44 | 48;
};

/**
 * Mutually-exclusive options as one control — used everywhere the server
 * enforces an either/or (House xor location note, Warehouse xor House,
 * TRANSFER xor ADJUSTMENT). Making it a toggle means the invalid combination
 * can't be expressed, rather than caught at submit. docs/PRD.md §6.15/§6.19.
 */
export function SegmentedToggle<T extends string>({
  options,
  value,
  onChange,
  height = 44,
}: SegmentedToggleProps<T>) {
  const theme = useTheme();
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';

  // One marker slides between the segments, rather than each segment lighting up in place.
  const [segment, setSegment] = useState(0);
  const index = options.findIndex((opt) => opt.value === value);
  const tint = options[index]?.activeTint;
  // Animates the position, not the pixels, so it doesn't slide in when the width is first measured.
  const position = useDerivedValue(() => withTiming(index, { duration: 240 }));
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: position.value * segment }] }));

  return (
    <View
      style={[styles.track, { backgroundColor: theme.surfaceAlt, height }]}
      onLayout={(e) => setSegment((e.nativeEvent.layout.width - TRACK_PADDING * 2) / options.length)}
    >
      {segment > 0 && index >= 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.marker,
            { width: segment, backgroundColor: tint ? theme[tint] : theme.surface, ...elevation(scheme, 'card') },
            slide,
          ]}
        />
      ) : null}
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <Pressable
            key={opt.value}
            onPress={() => onChange(opt.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            accessibilityLabel={opt.label}
            style={styles.segment}
          >
            {opt.icon ? (
              <Ionicons name={opt.icon} size={20} color={theme[active ? (opt.activeColor ?? 'primary') : 'muted']} />
            ) : (
              <AppText variant="label" color={active ? (opt.activeColor ?? 'ink') : 'muted'} style={styles.label}>
                {opt.label}
              </AppText>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { flexDirection: 'row', borderRadius: Radius.pill, padding: TRACK_PADDING },
  marker: { position: 'absolute', top: TRACK_PADDING, bottom: TRACK_PADDING, left: TRACK_PADDING, borderRadius: Radius.pill },
  segment: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.pill,
  },
  // The segment's full width: sized to its words, Android measured "৳ off" too narrow and dropped the "off".
  label: { alignSelf: 'stretch', textAlign: 'center' },
});
