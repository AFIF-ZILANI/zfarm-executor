/** @jsxImportSource nativewind */
import { Pressable, Text, View } from 'react-native';
import { router, type Href } from 'expo-router';
import Feather from '@expo/vector-icons/Feather';

import { RowIcon } from '@/components/ui/page';
import { useTheme } from '@/hooks/use-theme';
import { formatMoney, parseMoney } from '@/lib/format';

/** "Dec 25, 2026", or "Dec 25" in a list that only covers the last days. */
export const saleDate = (iso: string, year = true) =>
  new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(year && { year: 'numeric' }) });

export const discountText = (type: 'FLAT' | 'PERCENT' | null, value: string | number | null) =>
  type === null || value === null ? null : type === 'FLAT' ? `${formatMoney(value)} off` : `${parseMoney(value)}% off`;

/** One line of a bill: what it is on the left, the amount on the right. */
export function MoneyRow({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View className="flex-row items-baseline gap-4">
      <Text className={`flex-1 text-body ${strong ? 'font-body-medium text-ink' : 'font-body text-muted'}`}>{label}</Text>
      <Text className={`text-body text-ink ${strong ? 'font-body-semibold' : 'font-body'}`}>{value}</Text>
    </View>
  );
}

/** Opens Sold packs, the QR sales whose packs still have to be scanned out. */
export function SoldPacksRow({ note, count }: { note: string; count?: number }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={() => router.push('/sell-scan' as Href)}
      accessibilityRole="button"
      accessibilityLabel={`Sold packs, ${note}`}
      className="flex-row items-center gap-4 p-4 active:bg-background"
    >
      <RowIcon icon="maximize" />
      <View className="flex-1">
        <Text className="font-body-medium text-body text-ink">Sold packs</Text>
        <Text className="font-body text-caption text-muted">{note}</Text>
      </View>
      {count ? <Text className="font-body-semibold text-body text-primary">{count}</Text> : null}
      <Feather name="chevron-right" size={24} color={theme.muted} />
    </Pressable>
  );
}
