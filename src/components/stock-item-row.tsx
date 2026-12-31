/** @jsxImportSource nativewind */
import { Pressable, Text, View } from 'react-native';
import { router, type Href } from 'expo-router';

import type { IconName } from '@/components/ui/icon';
import { Bar, Divider, RowIcon } from '@/components/ui/page';
import { humanise } from '@/lib/profile-format';
import { formatStock, levelRatio, stockFigure, stockState, type StockLine } from '@/lib/stock-summary';

const CATEGORY_ICON: Record<string, IconName> = {
  FEED: 'package',
  MEDICINE: 'plus-square',
  VACCINE: 'shield',
  SUPPLEMENT: 'droplet',
  BIOSECURITY: 'shield',
  EQUIPMENT: 'tool',
  CLEANING_SUPPLIES: 'wind',
  HUSK: 'layers',
  UTILITIES: 'zap',
  MAINTENANCE: 'tool',
  TRANSPORTATION: 'truck',
};

export const categoryIcon = (category: string): IconName => CATEGORY_ICON[category] ?? 'box';

const LOOK = {
  OK: { text: 'text-ink', bar: 'bg-primary', say: '' },
  LOW: { text: 'text-warning', bar: 'bg-warning', say: ', low' },
  OUT: { text: 'text-error', bar: 'bg-error', say: ', out of stock' },
} as const;

/** One item in the stock list: what it is, how much is left, and how full it is (half way is the reorder level).
 *  Only the figure and the bar carry the state's colour; the section it sits in says it in words. */
export function StockItemRow({ line, last }: { line: StockLine; last: boolean }) {
  const look = LOOK[stockState(line)];
  const figure = stockFigure(line.balance, line.item);
  const ratio = levelRatio(line);
  const reorder = Number(line.item.reorder_level ?? 0);

  return (
    <>
      <Pressable
        onPress={() => router.push(`/stock/${line.item.id}` as Href)}
        accessibilityRole="button"
        accessibilityLabel={`${line.item.name}, ${formatStock(line.balance, line.item)}${look.say}`}
        className="flex-row items-center gap-4 p-4 active:bg-background"
      >
        <RowIcon icon={categoryIcon(line.item.category)} />
        <View className="flex-1 gap-2">
          <View className="flex-row items-start gap-2">
            <View className="flex-1">
              <Text className="font-body-medium text-body text-ink" numberOfLines={2}>
                {line.item.name}
              </Text>
              <Text className="font-body text-caption text-muted" numberOfLines={1}>
                {reorder > 0 ? `Reorder at ${formatStock(reorder, line.item)}` : humanise(line.item.category)}
              </Text>
            </View>
            <View className="items-end">
              <Text className={`font-body-semibold text-body ${look.text}`}>{figure.main}</Text>
              {figure.sub ? <Text className="font-body text-caption text-muted">{figure.sub}</Text> : null}
            </View>
          </View>
          {ratio === null ? null : <Bar ratio={ratio} className={look.bar} />}
        </View>
      </Pressable>
      {last ? null : <Divider />}
    </>
  );
}
