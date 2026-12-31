/** @jsxImportSource nativewind */
import { Pressable, Text, View } from 'react-native';
import { router, type Href } from 'expo-router';
import Feather from '@expo/vector-icons/Feather';

import { Bar, Divider } from '@/components/ui/page';
import { useTheme } from '@/hooks/use-theme';
import { dayOfCycle, expectedCycleDays } from '@/lib/farm';
import { cycleProgress } from '@/lib/houses-summary';
import { humanise } from '@/lib/profile-format';
import type { BatchHouseBalance, House } from '@/lib/types';

/** "No. 3, Grower, capacity 4,000". The number is here, not leading: house numbers are not unique. */
export const houseMeta = (house: House) =>
  [
    house.number ? `No. ${house.number}` : null,
    humanise(house.type),
    house.capacity ? `capacity ${house.capacity.toLocaleString()}` : null,
  ]
    .filter(Boolean)
    .join(', ');

/** The square that starts a row about a batch: which day it is, or a house when nobody is in it. */
export function DayBox({ day, late }: { day: number | null; late?: boolean }) {
  const theme = useTheme();
  const color = late ? 'text-error' : 'text-primary';
  const fill = late ? 'bg-errorFill' : day === null ? 'bg-background' : 'bg-primary/10';
  return (
    <View className={`items-center justify-center rounded-control ${fill}`} style={{ width: 48, height: 56 }}>
      {day === null ? (
        <Feather name="home" size={24} color={theme.muted} />
      ) : (
        <>
          <Text className={`font-body text-tab ${color}`}>Day</Text>
          <Text className={`font-body-semibold text-body ${color}`}>{day}</Text>
        </>
      )}
    </View>
  );
}

/** One house, on Home and on Houses: which day its batch is on, its birds, and how long until the planned sale. */
export function HouseRow({
  id,
  name,
  balance,
  meta,
  last,
}: {
  id: string;
  name: string;
  /** The live batch in it; null for an empty house. */
  balance: BatchHouseBalance | null;
  /** What the house is, under its name. Home leaves it out. */
  meta?: string;
  last: boolean;
}) {
  const batch = balance?.batch;
  const day = batch ? dayOfCycle(batch.starting_date) : 0;
  const expected = batch ? expectedCycleDays(batch) : 0;
  const progress = batch ? cycleProgress(day, expected) : null;
  const away = Math.abs(expected - day);
  const days = `${away} ${away === 1 ? 'day' : 'days'}`;
  const toSale = progress?.over ? `${days} past the sale day` : away === 0 ? 'Sale day is today' : `${days} to sale`;

  return (
    <>
      <Pressable
        onPress={() => router.push(`/houses/${id}` as Href, { withAnchor: true })}
        accessibilityRole="button"
        accessibilityLabel={[
          name,
          balance ? `${balance.quantity.toLocaleString()} birds` : 'empty',
          meta,
          progress ? `${progress.label}, ${toSale}` : null,
        ]
          .filter(Boolean)
          .join(', ')}
        className="flex-row items-center gap-4 p-4 active:bg-background"
      >
        <DayBox day={batch ? day : null} />
        <View className="flex-1 gap-2">
          <View>
            <View className="flex-row items-baseline gap-2">
              <Text className="flex-1 font-body-medium text-body text-ink" numberOfLines={1}>
                {name}
              </Text>
              {balance ? (
                <Text className="font-body-semibold text-body text-ink">
                  {balance.quantity.toLocaleString()} <Text className="font-body text-caption text-muted">birds</Text>
                </Text>
              ) : (
                <Text className="font-body text-caption text-muted">Empty</Text>
              )}
            </View>
            {meta ? (
              <Text className="font-body text-caption text-muted" numberOfLines={1}>
                {meta}
              </Text>
            ) : null}
          </View>
          {progress && (
            <>
              <Bar ratio={progress.ratio} className={progress.over ? 'bg-error' : 'bg-primary'} />
              <Text className={`font-body text-caption ${progress.over ? 'text-error' : 'text-muted'}`}>{toSale}</Text>
            </>
          )}
        </View>
      </Pressable>
      {last ? null : <Divider />}
    </>
  );
}
