/** @jsxImportSource nativewind */
import { Pressable, Text, View } from 'react-native';

import { DayBox } from '@/components/house-row';
import { Divider } from '@/components/ui/page';
import {
  METHOD_LABEL,
  dateOfDay,
  relativeDay,
  shortDate,
  type VaccineScheduleRow,
} from '@/lib/vaccine-schedule';

type Props = {
  row: VaccineScheduleRow;
  today: number;
  startingDate: string;
  houseId?: string;
  last?: boolean;
  onPress?: () => void;
};

/** One vaccine: the batch day in the square, the purpose as the title, and one line of what matters for
 *  its state. Only a due row carries a tag -- the section it sits in says the rest. */
export function VaccineRow({ row, today, startingDate, houseId, last, onPress }: Props) {
  const here = row.houses.find((h) => h.id === houseId);
  const pending = row.status === 'PENDING';
  const doneHere = pending && !!here?.confirm;
  const due = pending && !doneHere && row.day <= today;
  const overdue = due && row.day < today;

  const waiting = row.houses.filter((h) => !h.confirm).map((h) => h.name);
  const detail = doneHere
    ? [`Done here · ${here?.confirm?.confirmed_by.name}`, waiting.length ? `waiting on ${waiting.join(', ')}` : null]
    : row.status === 'DONE'
      ? [
          `Done · ${row.confirmed_by?.name ?? '—'}`,
          row.confirmed_at ? shortDate(new Date(row.confirmed_at)) : null,
          row.houses.length > 1 ? `${row.houses.length} houses` : null,
        ]
      : row.status === 'CANCELLED'
        ? ['Cancelled', row.reason]
        : [
            shortDate(dateOfDay(startingDate, row.day)),
            row.day === today ? null : relativeDay(row.day, today),
            row.method ? METHOD_LABEL[row.method] : null,
            row.day !== row.planned_day ? `moved from Day ${row.planned_day}` : null,
          ];

  const cancelled = row.status === 'CANCELLED';
  const line = detail.filter(Boolean).join(' · ');

  return (
    <>
      <Pressable
        onPress={onPress}
        disabled={!onPress}
        accessibilityRole={onPress ? 'button' : undefined}
        accessibilityLabel={[`Day ${row.day}`, row.purposeRef.label, overdue ? 'overdue' : due ? 'due today' : null, line]
          .filter(Boolean)
          .join(', ')}
        className="flex-row items-center gap-4 p-4 active:bg-background"
      >
        <DayBox day={row.day} late={overdue} />
        <View className="flex-1">
          <View className="flex-row items-center gap-2">
            <Text
              className={`flex-1 font-body-medium text-body ${cancelled ? 'text-muted line-through' : 'text-ink'}`}
              numberOfLines={1}
            >
              {row.purposeRef.label}
            </Text>
            {due ? (
              <Text
                className={`overflow-hidden rounded-full px-2 py-1 font-body-medium text-tab ${
                  overdue ? 'bg-errorFill text-error' : 'bg-warningFill text-warning'
                }`}
              >
                {overdue ? 'Overdue' : 'Due today'}
              </Text>
            ) : null}
          </View>
          <Text className="font-body text-caption text-muted" numberOfLines={1}>
            {line}
          </Text>
        </View>
      </Pressable>
      {last ? null : <Divider />}
    </>
  );
}
