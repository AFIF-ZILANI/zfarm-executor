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

/** One place's line: `delta` is what arrives (+) or leaves (-); null until there is an amount to show. */
export function changeRow({
  name,
  type,
  now,
  delta,
  format,
}: Pick<StockChangeRow, 'name' | 'type'> & {
  now: number;
  delta: number | null;
  format: (n: number) => string;
}): StockChangeRow {
  const after = now + (delta ?? 0);
  return {
    name,
    type,
    now: format(now),
    // Taking everything can land a float hair under zero, which would read "-0".
    after: delta ? format(Math.abs(after) < 1e-6 ? 0 : after) : null,
    change: delta ? { text: `${delta > 0 ? '+' : '−'} ${format(Math.abs(delta))}`, arrives: delta > 0 } : null,
  };
}

/** What a move does to each place, top one gives, bottom one gets: what is there now and what will be. */
export function StockChange({ rows }: { rows: StockChangeRow[] }) {
  return (
    <View className="gap-4">
      {rows.map((r) => (
        <View
          key={r.name}
          accessible
          accessibilityLabel={`${r.name}, now ${r.now}${r.after ? `, after this ${r.after}` : ''}`}
          className="flex-row items-center gap-4"
        >
          <RowIcon icon={r.type === 'WAREHOUSE' ? 'package' : 'home'} />
          <View className="flex-1">
            <View className="flex-row items-center gap-2">
              <Text className="flex-1 font-body text-caption text-muted" numberOfLines={1}>
                {r.name}
              </Text>
              {r.change ? (
                <Text className={`font-body-medium text-caption ${r.change.arrives ? 'text-success' : 'text-error'}`}>
                  {r.change.text}
                </Text>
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
