/** @jsxImportSource nativewind */
import type { ComponentProps } from 'react';
import { Pressable, Text, View } from 'react-native';
import Feather from '@expo/vector-icons/Feather';

import { RowIcon } from '@/components/ui/page';
import { useTheme } from '@/hooks/use-theme';

type SettingRowProps = {
  icon: ComponentProps<typeof RowIcon>['icon'];
  /** Colour only for a state that needs a look, or a way out such as Log out. */
  tone?: ComponentProps<typeof RowIcon>['tone'];
  label: string;
  note?: string;
  /** Makes the row tappable. */
  onPress?: () => void;
  /** The chevron is for a row that opens a screen; Log out asks a question instead. */
  chevron?: boolean;
};

/** One line of a settings list: its icon, what it is, a quiet line under it, and a chevron when it opens something. */
export function SettingRow({ icon, tone, label, note, onPress, chevron = !!onPress }: SettingRowProps) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={note ? `${label}, ${note}` : label}
      className="flex-row items-center gap-4 p-4 active:bg-background"
    >
      <RowIcon icon={icon} tone={tone} />
      <View className="flex-1">
        <Text className="font-body-medium text-body text-ink">{label}</Text>
        {note ? <Text className="font-body text-caption text-muted">{note}</Text> : null}
      </View>
      {chevron ? <Feather name="chevron-right" size={24} color={theme.muted} /> : null}
    </Pressable>
  );
}
