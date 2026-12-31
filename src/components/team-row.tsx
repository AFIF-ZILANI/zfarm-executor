/** @jsxImportSource nativewind */
import { Pressable, Text, View } from 'react-native';
import { router, type Href } from 'expo-router';

import { Avatar } from '@/components/ui/avatar';
import { Bar, Divider } from '@/components/ui/page';
import { formatSignedPoints } from '@/lib/format';
import { humanise } from '@/lib/profile-format';
import { taskStatusLine, type MemberStat } from '@/lib/team-view';

const STATUS_TAG = {
  critical: 'bg-errorFill text-error',
  ink: 'bg-background text-ink',
  success: 'bg-success/10 text-success',
  muted: 'text-muted',
} as const;

/** One person on the team: who they are, how their day is going, and their points this month. */
export function TeamRow({ stat, last }: { stat: MemberStat; last: boolean }) {
  const { member } = stat;
  const status = taskStatusLine(stat);

  return (
    <>
      <Pressable
        onPress={() => router.push(`/team/${member.id}` as Href, { withAnchor: true })}
        accessibilityRole="button"
        accessibilityLabel={`${member.profile.name}, ${humanise(member.role)}, ${status.text}, ${stat.points} points this month`}
        className="flex-row items-center gap-4 p-4 active:bg-background"
      >
        <Avatar name={member.profile.name} uri={member.profile.avatar?.image_url} size={48} />
        <View className="flex-1 gap-2">
          <View className="flex-row items-center gap-2">
            <View className="flex-1">
              <Text className="font-body-medium text-body text-ink" numberOfLines={1}>
                {member.profile.name}
              </Text>
              <Text className="font-body text-caption text-muted" numberOfLines={1}>
                {humanise(member.role)}, <Text className={stat.points < 0 ? 'text-error' : undefined}>{formatSignedPoints(stat.points)} points</Text>
              </Text>
            </View>
            <Text
              className={`overflow-hidden rounded-full font-body-medium text-tab ${stat.total ? 'px-2 py-1' : ''} ${STATUS_TAG[status.tone]}`}
            >
              {status.text}
            </Text>
          </View>
          {stat.total ? <Bar ratio={stat.done / stat.total} className={stat.pending ? 'bg-primary' : 'bg-success'} /> : null}
        </View>
      </Pressable>
      {last ? null : <Divider />}
    </>
  );
}
