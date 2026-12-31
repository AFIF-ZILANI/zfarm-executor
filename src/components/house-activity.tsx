/** @jsxImportSource nativewind */
import { Pressable, Text, View } from 'react-native';
import { router, type Href } from 'expo-router';

import { Divider, ListCard, RowIcon, SectionHead } from '@/components/ui/page';
import { useGetData, type Paginated } from '@/lib/api';
import { ACTIVITY_ICON, activityMeta, type ActivityEntry } from '@/lib/house-activity';
import { can } from '@/lib/permissions';
import { useSession } from '@/lib/session';

/** One line of a house's history: what happened, then detail, who and which batch, and when. */
export function ActivityRow({
  entry,
  stamp,
  last,
  onPress,
}: {
  entry: ActivityEntry;
  stamp: { time: string | null; day: string | null };
  last: boolean;
  /** Set where the row can be opened: a manager's usage rows open Fix usage. */
  onPress?: () => void;
}) {
  const meta = activityMeta(entry);
  return (
    <>
      <Pressable
        onPress={onPress}
        disabled={!onPress}
        accessibilityRole={onPress ? 'button' : undefined}
        accessibilityHint={onPress ? 'Opens Fix usage' : undefined}
        className="flex-row items-center gap-4 p-4 active:bg-background"
      >
        {/* Deaths are the one thing worth spotting from across the list. */}
        <RowIcon icon={ACTIVITY_ICON[entry.kind]} tone={entry.kind === 'MORTALITY' ? 'critical' : 'primary'} />
        <View className="flex-1">
          <Text className="font-body-medium text-body text-ink" numberOfLines={2}>
            {entry.title}
          </Text>
          {meta ? (
            <Text className="font-body text-caption text-muted" numberOfLines={2}>
              {meta}
            </Text>
          ) : null}
        </View>
        <View className="items-end">
          {stamp.time ? <Text className="font-body text-caption text-ink">{stamp.time}</Text> : null}
          {stamp.day ? <Text className="font-body text-caption text-muted">{stamp.day}</Text> : null}
        </View>
      </Pressable>
      {last ? null : <Divider />}
    </>
  );
}

/** For a manager, a usage row opens Fix usage (managers and admins can correct or remove a wrong record). */
export function useFixUsage() {
  const { employee } = useSession();
  const manager = can(employee?.role, 'assign_task');
  return (entry: ActivityEntry) =>
    manager && entry.kind === 'USE' ? () => router.push({ pathname: '/fix-usage', params: { id: entry.id } }) : undefined;
}

/** The five latest things recorded in a house. Written as a hook so the screen refreshes it with the rest. */
export function useHouseActivityPreview(houseId: string) {
  return useGetData<Paginated<ActivityEntry>>(`/houses/${houseId}/activity?limit=5`, ['house-activity', houseId, 'preview']);
}

/** The house screen's "Recent activity": the latest five and a way into the full history. Renders nothing
 *  until the house has a history, like the other house cards. */
export function HouseActivityCard({
  houseId,
  results,
  stamp,
}: {
  houseId: string;
  results: ActivityEntry[] | undefined;
  stamp: (entry: ActivityEntry) => { time: string | null; day: string };
}) {
  const onFix = useFixUsage();
  if (!results?.length) return null;
  return (
    <>
      <SectionHead
        title="Recent activity"
        action="See all"
        onAction={() => router.push(`/houses/${houseId}/activity` as Href)}
      />
      <ListCard>
        {results.map((e, i) => (
          <ActivityRow
            key={`${e.kind}:${e.id}`}
            entry={e}
            stamp={stamp(e)}
            last={i === results.length - 1}
            onPress={onFix(e)}
          />
        ))}
      </ListCard>
    </>
  );
}
