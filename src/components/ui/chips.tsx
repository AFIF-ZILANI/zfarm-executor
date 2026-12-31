/** @jsxImportSource nativewind */
import { Pressable, ScrollView, Text, View } from 'react-native';
import Feather from '@expo/vector-icons/Feather';

import type { IconName } from '@/components/ui/icon';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type Chip<T extends string> = { value: T; label: string; count?: number; icon?: IconName };

/** Filters for the list below, one line that scrolls sideways and runs off both edges of the page. */
export function Chips<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly Chip<T>[];
  value: T | null;
  onChange: (value: T) => void;
}) {
  const theme = useTheme();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      style={{ marginHorizontal: -Spacing.md }}
      contentContainerStyle={{ paddingHorizontal: Spacing.md }}
    >
      <View className="flex-row gap-2">
        {options.map((o) => {
          const on = o.value === value;
          return (
            <Pressable
              key={o.value}
              onPress={() => onChange(o.value)}
              hitSlop={4}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={o.count === undefined ? o.label : `${o.label}, ${o.count}`}
              className={`flex-row items-center gap-2 rounded-full px-4 ${on ? 'bg-primary' : 'bg-surface active:bg-line'}`}
              style={{ minHeight: 40 }}
            >
              {o.icon ? <Feather name={o.icon} size={16} color={on ? theme.onPrimary : theme.muted} /> : null}
              <Text className={`font-body-medium text-caption ${on ? 'text-onPrimary' : 'text-ink'}`}>{o.label}</Text>
              {o.count === undefined ? null : (
                <Text className={`font-body text-caption ${on ? 'text-onPrimary' : 'text-muted'}`}>{o.count}</Text>
              )}
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}
