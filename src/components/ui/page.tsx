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
        contentContainerStyle={{ paddingBottom: Math.max(tabSpace, insets.bottom) + Spacing.md }}
        // A tap on a row while the keyboard is up opens the row, instead of only closing the keyboard.
        keyboardShouldPersistTaps="handled"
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

/** A card in place of a list: loading, empty, or couldn't load. */
export function StateCard({ children }: { children: ReactNode }) {
  return (
    <View className="mt-6">
      <ListCard>{children}</ListCard>
    </View>
  );
}

/** The last row of a card that opens or unfolds the rest of its list. */
export function MoreRow({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      className="min-h-tap items-center justify-center border-t border-line active:bg-background"
    >
      <Text className="font-body-medium text-caption text-primary">{label}</Text>
    </Pressable>
  );
}

/** How far along something is: a house's cycle, a person's day, how full an item is. */
export function Bar({ ratio, className = 'bg-primary' }: { ratio: number; className?: string }) {
  return (
    <View className="h-1 overflow-hidden rounded-full bg-line">
      <View className={`h-1 rounded-full ${className}`} style={{ width: `${Math.round(ratio * 100)}%` }} />
    </View>
  );
}

/** The same on the header's glass, in white. */
export function HeroBar({ ratio }: { ratio: number }) {
  return (
    <View className="h-bar overflow-hidden rounded-full bg-onHero/30">
      <View className="h-bar rounded-full bg-onHero" style={{ width: `${Math.round(ratio * 100)}%` }} />
    </View>
  );
}

/** The upright line between two figures on the header's glass. */
export function HeroRule() {
  return <View className="my-4 w-px bg-onHero/30" />;
}

/** A section's heading in the serif, with its one action on the right. */
export function SectionHead({
  title,
  note,
  action,
  onAction,
  onCancel,
}: {
  title: string;
  note?: string;
  action?: string;
  onAction?: () => void;
  /** Given, a Cancel sits after the action: the way out of picking rows. */
  onCancel?: () => void;
}) {
  return (
    <View className="mb-2 mt-8 flex-row items-end gap-4">
      {/* One text that takes the whole row: sized to its words, Android rounded "Running low" a hair too narrow after
          a change and cut off the second word. */}
      <Text className="flex-1 font-heading text-title text-ink">
        {title}
        {note ? <Text className="font-body text-caption text-muted">{`  ${note}`}</Text> : null}
      </Text>
      {action ? (
        <Pressable onPress={onAction} accessibilityRole="button" accessibilityLabel={action} hitSlop={16}>
          <Text className="font-body-medium text-caption text-primary">{action}</Text>
        </Pressable>
      ) : null}
      {onCancel ? (
        <Pressable onPress={onCancel} accessibilityRole="button" accessibilityLabel="Cancel" hitSlop={8}>
          <Text className="font-body-medium text-caption text-muted">Cancel</Text>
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
