/** @jsxImportSource nativewind */
import { Text, View } from 'react-native';

import { RowIcon } from '@/components/ui/page';

export type StockChangeRow = {
  name: string;
  type: 'WAREHOUSE' | 'HOUSE';
  now: string;
  /** Null until an amount that can be moved is entered. */
  after: string | null;
  /** How much leaves (red) or arrives (green), with its sign, so the colour is never the only clue. */
  change: { text: string; arrives: boolean } | null;
};

/** What a move does to each place, top one gives, bottom one gets: what is there now and what will be. */
export function StockChange({ rows }: { rows: StockChangeRow[] }) {
  return (
    <View className="gap-4">
      {rows.map((r) => (
        <View
          key={r.name}
          accessible
          accessibilityLabel={`${r.name}, now ${r.now}${r.after ? `, after the move ${r.after}` : ''}`}
          className="flex-row items-center gap-4"
        >
          <RowIcon icon={r.type === 'WAREHOUSE' ? 'package' : 'home'} />
          <View className="flex-1">
            <View className="flex-row items-center gap-2">
              <Text className="flex-1 font-body text-caption text-muted" numberOfLines={1}>
                {r.name}
              </Text>
              {r.change ? (
                <View className={`rounded-full px-2 ${r.change.arrives ? 'bg-success/10' : 'bg-error/10'}`}>
                  <Text className={`font-body-medium text-caption ${r.change.arrives ? 'text-success' : 'text-error'}`}>
                    {r.change.text}
                  </Text>
                </View>
              ) : null}
            </View>
            {r.after ? (
              <Text className="font-body text-body text-muted">
                {r.now} → <Text className="font-body-semibold text-ink">{r.after}</Text>
              </Text>
            ) : (
              <Text className="font-body text-body text-ink">{r.now} now</Text>
            )}
          </View>
        </View>
      ))}
    </View>
  );
}
