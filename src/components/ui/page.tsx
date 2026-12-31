/** @jsxImportSource nativewind */
import { useContext, useState, type ComponentProps, type ComponentRef, type ReactNode, type Ref } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useIsFocused } from 'expo-router';
import Feather from '@expo/vector-icons/Feather';

import { Glass } from '@/components/ui/glass';
import { Hero } from '@/components/ui/hero';
import { TabBarSpace } from '@/components/ui/screen';
import { Spacing, elevation } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';

// The parts a tab with the blue header is built from: the four tabs share them so they can't drift apart.

/** The shell: one scrolling column that starts with the blue header. The strip behind the phone's status bar
 *  stays blue while the page scrolls, so its white icons are always readable. */
export function Page({
  hero,
  children,
  onRefresh,
  scrollRef,
}: {
  hero: ReactNode;
  children?: ReactNode;
  onRefresh?: () => Promise<unknown>;
  scrollRef?: Ref<ComponentRef<typeof ScrollView>>;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const tabSpace = useContext(TabBarSpace);
  const focused = useIsFocused();
  const [refreshing, setRefreshing] = useState(false);
  const pull = async () => {
    setRefreshing(true);
    // Offline a refetch can hang on the network for a long time: never hold the spinner past a few seconds.
    await Promise.race([onRefresh?.().catch(() => undefined), new Promise((ok) => setTimeout(ok, 8000))]);
    setRefreshing(false);
  };
  return (
    <View className="flex-1 bg-background">
      {focused ? <StatusBar style="light" /> : null}
      <View className="bg-hero" style={{ height: insets.top }} />
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={{ paddingBottom: tabSpace + Spacing.md }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          onRefresh ? (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void pull()}
              tintColor={theme.primary}
              colors={[theme.hero]}
            />
          ) : undefined
        }
      >
        <Hero>{hero}</Hero>
        <View className="px-4">{children}</View>
      </ScrollView>
    </View>
  );
}

/** A solid card for a list. The shadow sits on an outer view because the inner one clips its rows to the corners. */
export function ListCard({ children }: { children: ReactNode }) {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  return (
    <View className="rounded bg-surface" style={elevation(scheme, 'card')}>
      <View className="overflow-hidden rounded">{children}</View>
    </View>
  );
}

/** The line between two rows, inset to the text. */
export function Divider() {
  return <View className="mx-4 h-px bg-line" />;
}

/** A section's heading in the serif, with its one action on the right. */
export function SectionHead({
  title,
  note,
  action,
  onAction,
}: {
  title: string;
  note?: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <View className="mb-2 mt-8 flex-row items-end justify-between">
      <View className="flex-row items-baseline gap-2">
        <Text className="font-heading text-title text-ink">{title}</Text>
        {note ? <Text className="font-body text-caption text-muted">{note}</Text> : null}
      </View>
      {action ? (
        <Pressable onPress={onAction} accessibilityRole="button" accessibilityLabel={action} hitSlop={16}>
          <Text className="font-body-medium text-caption text-primary">{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** A second-level figure on the header's glass card. Tappable only when it leads somewhere. */
export function HeroFigure({ value, label, onPress }: { value: string; label: string; onPress?: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={`${label}, ${value}`}
      className="flex-1 p-4 active:opacity-70"
    >
      <Text className="font-body-semibold text-figure text-onHero" numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text className="font-body text-caption text-onHero">{label}</Text>
    </Pressable>
  );
}

/** A glass button in the header's top right corner. `children` is for a badge. */
export function HeroButton({
  icon,
  label,
  onPress,
  disabled,
  children,
}: {
  icon: ComponentProps<typeof Feather>['name'];
  label: string;
  onPress: () => void;
  disabled?: boolean;
  children?: ReactNode;
}) {
  const theme = useTheme();
  return (
    <Glass tone="hero">
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={label}
        disabled={disabled}
        accessibilityState={{ disabled: !!disabled }}
        className="h-icon w-icon items-center justify-center active:opacity-70"
      >
        <Feather name={icon} size={24} color={theme.onHero} style={{ opacity: disabled ? 0.4 : 1 }} />
      </Pressable>
      {children}
    </Glass>
  );
}

/** The square at the start of a row that carries its icon. Colour only when it means something. */
export function RowIcon({
  icon,
  tone = 'primary',
}: {
  icon: ComponentProps<typeof Feather>['name'];
  tone?: 'primary' | 'success' | 'warning' | 'critical';
}) {
  const theme = useTheme();
  const fill = { primary: 'bg-primary/10', success: 'bg-success/10', warning: 'bg-warningFill', critical: 'bg-errorFill' }[tone];
  return (
    <View className={`items-center justify-center rounded-control ${fill}`} style={{ width: 48, height: 48 }}>
      <Feather name={icon} size={24} color={theme[tone]} />
    </View>
  );
}
