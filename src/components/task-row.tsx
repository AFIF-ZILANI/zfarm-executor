/** @jsxImportSource nativewind */
import { Pressable, Text, View } from 'react-native';
import Feather from '@expo/vector-icons/Feather';

import { Divider } from '@/components/ui/page';
import { useTheme } from '@/hooks/use-theme';
import type { TaskAssignment } from '@/lib/types';

const NOTE = { overdue: 'text-error', open: 'text-muted', done: 'text-success' } as const;

/** One of my tasks, on Home and on the Tasks tab: its state, what and where, and when. */
export function TaskRow({
  task,
  state,
  when,
  note,
  onPress,
  last,
}: {
  task: Pick<TaskAssignment, 'title' | 'location_note'> & { house: { name: string } | null };
  state: keyof typeof NOTE;
  when: string;
  /** Under the time, in the state's colour. */
  note?: string;
  onPress?: () => void;
  last: boolean;
}) {
  const theme = useTheme();
  const done = state === 'done';
  const where = [task.house?.name, task.location_note].filter(Boolean).join(', ');
  return (
    <>
      <Pressable
        onPress={onPress}
        disabled={!onPress}
        accessibilityRole="button"
        accessibilityState={{ disabled: !onPress }}
        accessibilityLabel={[state === 'open' ? null : done ? 'Done' : 'Overdue', task.title, where, when, note]
          .filter(Boolean)
          .join(', ')}
        className="min-h-row flex-row items-center gap-4 px-4 py-2 active:bg-background"
      >
        <Feather
          name={done ? 'check-circle' : state === 'overdue' ? 'alert-circle' : 'circle'}
          size={24}
          color={done ? theme.success : state === 'overdue' ? theme.critical : theme.muted}
        />
        <View className="flex-1">
          <Text className={`font-body-medium text-body ${done ? 'text-muted' : 'text-ink'}`}>{task.title}</Text>
          {where ? (
            <Text className="font-body text-caption text-muted" numberOfLines={1}>
              {where}
            </Text>
          ) : null}
        </View>
        <View className="items-end">
          <Text className={`font-body-medium text-body ${done ? 'text-muted' : 'text-ink'}`}>{when}</Text>
          {note ? <Text className={`font-body-medium text-caption ${NOTE[state]}`}>{note}</Text> : null}
        </View>
      </Pressable>
      {last ? null : <Divider />}
    </>
  );
}
