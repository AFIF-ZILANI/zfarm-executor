/** @jsxImportSource nativewind */
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';

import { TeamRow } from '@/components/team-row';
import { Chips } from '@/components/ui/chips';
import { EmptyState, LoadFailed } from '@/components/ui/empty-state';
import { HeroTitle } from '@/components/ui/form-screen';
import { Glass } from '@/components/ui/glass';
import { HeroButton, HeroFigure, HeroRule, ListCard, Page, StateCard } from '@/components/ui/page';
import { Skeleton } from '@/components/ui/skeleton';
import { Spacing } from '@/constants/theme';
import { useGetData, type Paginated } from '@/lib/api';
import { useSession } from '@/lib/session';
import { monthRange } from '@/lib/farm';
import { goBack } from '@/lib/nav';
import { countByFilter, filterTeam, summarizeTeam, type TeamFilter } from '@/lib/team-view';
import type { Employee, ScoreEntry, TaskAssignment } from '@/lib/types';
import { useNow } from '@/lib/use-now';

const FILTERS: { value: TeamFilter; label: string }[] = [
  { value: 'ALL', label: 'All' },
  { value: 'OVERDUE', label: 'Overdue' },
  { value: 'OPEN', label: 'Open' },
  { value: 'DONE', label: 'Done' },
];

const EMPTY_FILTER: Record<Exclude<TeamFilter, 'ALL'>, string> = {
  OVERDUE: 'Nobody is overdue.',
  OPEN: 'Nobody has tasks left today.',
  DONE: 'Nobody has finished all their tasks yet.',
};

/** docs/layout/12-team.md — who's working, and how they're doing. Most overdue first: a manager scanning
 *  this is looking for the person who is behind, and alphabetical order hides them in the middle. */
export default function TeamScreen() {
  const { employee: actor } = useSession();
  // Held in state: new Date() during render is impure, and the overdue test needs one stable "now".
  const [now] = useNow();
  const { from, to } = monthRange(now);
  const [filter, setFilter] = useState<TeamFilter>('ALL');

  const employees = useGetData<Paginated<Employee>>('/employees?limit=100', ['employees', 'all']);

  const endOfToday = useMemo(() => {
    const d = new Date();
    d.setHours(23, 59, 59, 999);
    return d.toISOString();
  }, []);

  const tasks = useGetData<Paginated<TaskAssignment>>(
    // The server caps limit at 100; asking for more is a 400, which is how
    // this screen silently showed zeros for every stat.
    `/task-assignments?due_to=${endOfToday}&limit=100`,
    ['task-assignments', 'team-today'],
  );

  const scores = useGetData<Paginated<ScoreEntry>>(
    `/performance-score-entries?date_from=${from}&date_to=${to}&status=ACTIVE&limit=100`,
    ['performance-score-entries', 'team-mtd', from],
  );

  const summary = summarizeTeam(
    employees.data?.results ?? [],
    tasks.data?.results ?? [],
    scores.data?.results ?? [],
    now,
    actor?.id,
  );
  const counts = countByFilter(summary.members);
  const shown = filterTeam(summary.members, filter);

  const refresh = () => Promise.allSettled([employees.refetch(), tasks.refetch(), scores.refetch()]);

  // Until the first answer a count is unknown, not zero.
  const figure = (value: string) => (employees.data && tasks.data ? value : '–');
  const hero = (
    <>
      <HeroTitle
        title="Team"
        leading="back"
        onLeave={goBack}
        action={<HeroButton icon="user-plus" label="Assign a task" onPress={() => router.push('/assign')} />}
      />
      <Glass tone="hero" style={{ marginTop: Spacing.xxl }}>
        <View className="flex-row">
          <HeroFigure value={figure(String(summary.overdue))} label="Overdue" />
          <HeroRule />
          <HeroFigure value={figure(`${summary.done}/${summary.total}`)} label="Tasks done" />
          <HeroRule />
          <HeroFigure value={figure(String(summary.onShift))} label="On shift" />
        </View>
      </Glass>
    </>
  );

  return (
    <Page hero={hero} onRefresh={refresh}>
      {employees.isError && !employees.data ? (
        <StateCard>
          <LoadFailed what="the team" onRetry={() => void employees.refetch()} />
        </StateCard>
      ) : !employees.data ? (
        <StateCard>
          <View className="gap-6 p-4">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} height={48} />
            ))}
          </View>
        </StateCard>
      ) : summary.members.length === 0 ? (
        <StateCard>
          <EmptyState
            compact
            icon="users"
            tint="surfaceAlt"
            title="No employees yet."
            body="People are added in the admin dashboard."
          />
        </StateCard>
      ) : (
        <>
          <View className="my-6">
            <Chips
              options={FILTERS.map((f) => ({ ...f, count: counts[f.value] }))}
              value={filter}
              onChange={setFilter}
            />
          </View>
          <ListCard>
            {shown.length === 0 ? (
              <EmptyState
                compact
                icon="check-circle"
                tint="tintGreen"
                title={filter === 'ALL' ? 'Nobody yet.' : EMPTY_FILTER[filter]}
              />
            ) : (
              shown.map((stat, i) => <TeamRow key={stat.member.id} stat={stat} last={i === shown.length - 1} />)
            )}
          </ListCard>
        </>
      )}
    </Page>
  );
}
