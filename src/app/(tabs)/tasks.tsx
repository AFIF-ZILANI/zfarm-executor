/** @jsxImportSource nativewind */
import { Text, View } from 'react-native';
import { router, type Href } from 'expo-router';

import { TaskRow } from '@/components/task-row';
import { EmptyState, LoadFailed } from '@/components/ui/empty-state';
import { Glass } from '@/components/ui/glass';
import { HeroFigure, ListCard, Page, SectionHead } from '@/components/ui/page';
import { Skeleton } from '@/components/ui/skeleton';
import { SyncBanner } from '@/components/ui/sync-banner';
import { Spacing } from '@/constants/theme';
import { useGetData, type Paginated } from '@/lib/api';
import { formatTime } from '@/lib/format';
import { useSession } from '@/lib/session';
import { dueLabel, groupTasks, taskHref } from '@/lib/tasks-view';
import type { TaskAssignment } from '@/lib/types';
import { useNow } from '@/lib/use-now';

const DONE_SHOWN = 20;

/** docs/navigation-redesign-design.md Phase 3 — all of my tasks: overdue, today, later, and recently done. */
export default function MyTasksScreen() {
  const { employee, signedIn } = useSession();
  // Held in state (new Date() during render is impure) and refreshed on pull-down.
  const [now, setNow] = useNow();

  // Two queries: the server lists oldest-due first, so one mixed page of old Done rows could push
  // upcoming pending tasks off it. Done is a best-effort recent list (ceiling: the first 100 by due date).
  const mine = `employee_id=${employee?.id ?? ''}&limit=100`;
  const pendingQ = useGetData<Paginated<TaskAssignment>>(
    `/task-assignments?${mine}&status=PENDING`,
    ['task-assignments', 'mine', 'pending', employee?.id ?? 'none'],
    { enabled: !!employee },
  );
  const doneQ = useGetData<Paginated<TaskAssignment>>(
    `/task-assignments?${mine}&status=DONE`,
    ['task-assignments', 'mine', 'done', employee?.id ?? 'none'],
    { enabled: !!employee },
  );

  // After logout the session clears before the route unmounts; render nothing rather than flash.
  if (!signedIn) return null;

  const groups = groupTasks([...(pendingQ.data?.results ?? []), ...(doneQ.data?.results ?? [])], now);
  const total = groups.overdue.length + groups.today.length + groups.later.length + groups.done.length;

  const refresh = () => {
    setNow(new Date());
    return Promise.allSettled([pendingQ.refetch(), doneQ.refetch()]);
  };

  // Until the first answer a count is unknown, not zero.
  const count = (tasks: TaskAssignment[]) => (pendingQ.data ? String(tasks.length) : '–');

  const hero = (
    <>
      <Text className="font-body text-caption text-onHero">
        {now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
      </Text>
      <Text className="font-heading text-title text-onHero">My tasks</Text>
      <Glass tone="hero" style={{ marginTop: Spacing.xl }}>
        <View className="flex-row">
          <HeroFigure value={count(groups.overdue)} label="Overdue" />
          <View className="my-4 w-px bg-onHero/30" />
          <HeroFigure value={count(groups.today)} label="Due today" />
          <View className="my-4 w-px bg-onHero/30" />
          <HeroFigure value={count(groups.later)} label="Later" />
        </View>
      </Glass>
    </>
  );

  const section = (title: string, tasks: TaskAssignment[], state: 'overdue' | 'open' | 'done') =>
    tasks.length === 0 ? null : (
      <>
        <SectionHead title={title} note={String(tasks.length)} />
        <ListCard>
          {tasks.map((task, i) => {
            const at = state === 'done' ? (task.completed_at ?? task.due_at) : task.due_at;
            const day = dueLabel(at, now);
            return (
              <TaskRow
                key={task.id}
                task={task}
                state={state}
                // An unreadable due date has no day; say so instead of "NaN:NaN".
                when={day ? formatTime(at) : 'No time'}
                // The Today section already says the day; elsewhere it matters.
                note={state === 'open' && day === 'Today' ? undefined : day || undefined}
                onPress={() => router.push((state === 'done' ? `/tasks/${task.id}` : taskHref(task)) as Href)}
                last={i === tasks.length - 1}
              />
            );
          })}
        </ListCard>
      </>
    );

  return (
    <Page hero={hero} onRefresh={refresh}>
      <SyncBanner />

      {pendingQ.data && total > 0 ? (
        <>
          {section('Overdue', groups.overdue, 'overdue')}
          {section('Today', groups.today, 'open')}
          {section('Later', groups.later, 'open')}
          {section('Done', groups.done.slice(0, DONE_SHOWN), 'done')}
        </>
      ) : (
        <View className="mt-6">
          <ListCard>
            {pendingQ.isError && !pendingQ.data ? (
              <LoadFailed what="your tasks" onRetry={() => void refresh()} />
            ) : !pendingQ.data ? (
              <View className="gap-6 p-4">
                {[0, 1, 2].map((i) => (
                  <Skeleton key={i} height={40} />
                ))}
              </View>
            ) : (
              <EmptyState
                compact
                icon="check-circle"
                tint="tintGreen"
                title="No tasks assigned to you."
                body="New tasks from your manager show up here."
              />
            )}
          </ListCard>
        </View>
      )}
    </Page>
  );
}
