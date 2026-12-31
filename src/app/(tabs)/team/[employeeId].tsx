/** @jsxImportSource nativewind */
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams, type Href } from 'expo-router';

import { InfoRow, openLink } from '@/components/profile-parts';
import { ScoreRow } from '@/components/score-row';
import { TaskRow } from '@/components/task-row';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { EmptyState, LoadFailed } from '@/components/ui/empty-state';
import { HeroTitle } from '@/components/ui/form-screen';
import { Glass } from '@/components/ui/glass';
import type { IconName } from '@/components/ui/icon';
import { Divider, HeroFigure, HeroRule, ListCard, MoreRow, Page, SectionHead, StateCard } from '@/components/ui/page';
import { Skeleton } from '@/components/ui/skeleton';
import { Spacing } from '@/constants/theme';
import { useGetData, type Paginated } from '@/lib/api';
import { useSession } from '@/lib/session';
import { monthRange } from '@/lib/farm';
import { formatSignedPoints, formatTime } from '@/lib/format';
import { goBack } from '@/lib/nav';
import { formatDate, roleLabel, statusLabel } from '@/lib/profile-format';
import { dueLabel, groupTasks } from '@/lib/tasks-view';
import type { Employee, ScoreEntry, TaskAssignment } from '@/lib/types';
import { useNow } from '@/lib/use-now';

const SHOWN = 4;

type About = { label: string; value: string | null; icon?: IconName; url?: string };

/**
 * docs/layout/13-employee-detail.md — one person: who they are, what is on their plate, and their record.
 * Managers see others' scores here; a Worker sees only their own on /performance. The split is
 * capability-driven, not two components.
 *
 * No payroll section: a manager sees points, not pay. Putting a colleague's salary here is a privacy
 * problem the app doesn't need.
 */
export default function EmployeeDetailScreen() {
  const { employeeId } = useLocalSearchParams<{ employeeId: string }>();
  const { employee: actor } = useSession();
  // Held in state: new Date() during render is impure, and the day's bounds need one stable "now".
  const [now] = useNow();
  const { from, to } = monthRange(now);
  const [allTasks, setAllTasks] = useState(false);
  const [allScores, setAllScores] = useState(false);

  const { startOfToday, endOfToday } = useMemo(() => {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    const end = new Date(now);
    end.setHours(23, 59, 59, 999);
    return { startOfToday: start.toISOString(), endOfToday: end.toISOString() };
  }, [now]);

  const person = useGetData<Employee>(`/employees/${employeeId}`, ['employees', employeeId]);
  // Everything still open, however old: an overdue task from last week must not vanish from this page.
  const pending = useGetData<Paginated<TaskAssignment>>(
    `/task-assignments?employee_id=${employeeId}&status=PENDING&limit=100`,
    ['task-assignments', 'employee', employeeId, 'pending'],
  );
  const doneToday = useGetData<Paginated<TaskAssignment>>(
    `/task-assignments?employee_id=${employeeId}&status=DONE&due_from=${startOfToday}&due_to=${endOfToday}&limit=50`,
    ['task-assignments', 'employee', employeeId, 'done-today'],
  );
  // Settled entries only: a voided or disputed one does not count towards pay, so it must not count here.
  const scores = useGetData<Paginated<ScoreEntry>>(
    `/performance-score-entries?employee_id=${employeeId}&date_from=${from}&date_to=${to}&status=ACTIVE&limit=100`,
    ['performance-score-entries', employeeId, from],
  );

  const employee = person.data;
  const groups = groupTasks(pending.data?.results ?? [], now);
  const finished = doneToday.data?.results ?? [];
  // Everything assigned, in the order a manager cares about: late, due today, coming up, then finished today.
  const assigned = [
    ...groups.overdue.map((task) => ({ task, state: 'overdue' as const })),
    ...groups.today.map((task) => ({ task, state: 'open' as const })),
    ...groups.later.map((task) => ({ task, state: 'open' as const })),
    ...finished.map((task) => ({ task, state: 'done' as const })),
  ];
  const todayTotal = groups.today.length + finished.length;
  const openCount = groups.overdue.length + groups.today.length + groups.later.length;
  const shownTasks = allTasks ? assigned : assigned.slice(0, SHOWN);

  const entries = scores.data?.results ?? [];
  const points = entries.reduce((sum, e) => sum + e.points, 0);
  const onProbation = employee?.employment_status === 'PROBATION' && !!employee.probation_end_date;

  const assign = () => router.push(`/assign?employee_id=${employeeId}` as Href);

  const refresh = () =>
    Promise.allSettled([person.refetch(), pending.refetch(), doneToday.refetch(), scores.refetch()]);

  if (!employee) {
    return (
      <Page hero={<HeroTitle title="Employee" leading="back" onLeave={goBack} />} onRefresh={refresh}>
        <StateCard>
          {person.isError ? (
            <LoadFailed what="this person" onRetry={() => void person.refetch()} />
          ) : (
            <View className="gap-6 p-4">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} height={48} />
              ))}
            </View>
          )}
        </StateCard>
      </Page>
    );
  }

  const { profile } = employee;
  const joined = formatDate(employee.joining_date);
  const month = now.toLocaleDateString(undefined, { month: 'long' });
  // Until the first answer a count is unknown, not zero.
  const figure = (value: string, known: boolean) => (known ? value : '–');
  const about: About[] = [
    { label: 'Mobile', value: profile.mobile, icon: 'phone', url: `tel:${profile.mobile}` },
    ...(profile.email
      ? [{ label: 'Email', value: profile.email, icon: 'mail', url: `mailto:${profile.email}` } satisfies About]
      : []),
    ...(joined ? [{ label: 'Joined', value: joined }] : []),
    ...(onProbation ? [{ label: 'Probation ends', value: formatDate(employee.probation_end_date as string) }] : []),
  ];

  const hero = (
    <>
      <HeroTitle
        title={profile.name}
        subtitle={[roleLabel(employee.role), statusLabel(employee.employment_status)].filter(Boolean).join(', ')}
        leading="back"
        onLeave={goBack}
        action={<Avatar name={profile.name} uri={profile.avatar?.image_url} size={56} />}
      />
      <Glass tone="hero" style={{ marginTop: Spacing.xxl }}>
        <View className="flex-row">
          <HeroFigure value={figure(String(groups.overdue.length), !!pending.data)} label="Overdue" />
          <HeroRule />
          <HeroFigure
            value={figure(`${finished.length}/${todayTotal}`, !!pending.data && !!doneToday.data)}
            label="Done today"
          />
          <HeroRule />
          <HeroFigure value={figure(formatSignedPoints(points), !!scores.data)} label="Points" />
        </View>
      </Glass>
    </>
  );

  return (
    <Page hero={hero} onRefresh={refresh}>
      {/* Rate is primary: it's the action that decays if it isn't instant. */}
      <View className="mt-6 flex-row gap-4">
        <View className="flex-1">
          <Button label="Rate" icon="award" onPress={() => router.push(`/score?employee_id=${employeeId}` as Href)} />
        </View>
        <View className="flex-1">
          <Button variant="secondary" label="Assign" icon="plus" onPress={assign} block tall />
        </View>
      </View>

      <SectionHead title="Tasks" note={assigned.length ? `${openCount} open` : undefined} />
      <ListCard>
        {pending.isError && !pending.data ? (
          <LoadFailed what="their tasks" onRetry={() => void pending.refetch()} />
        ) : !pending.data ? (
          <View className="gap-6 p-4">
            <Skeleton height={40} />
            <Skeleton height={40} />
          </View>
        ) : assigned.length === 0 ? (
          <EmptyState
            compact
            icon="check-circle"
            tint="tintGreen"
            title="Nothing assigned."
            action={{ label: 'Assign a task', onPress: assign }}
          />
        ) : (
          <>
            {shownTasks.map(({ task, state }, i) => {
              const day = dueLabel(task.due_at, now);
              return (
                <TaskRow
                  key={task.id}
                  task={task}
                  state={state}
                  when={day ? formatTime(task.due_at) : 'No time'}
                  note={state === 'done' ? 'Done' : day || undefined}
                  onPress={state === 'done' ? undefined : () => router.push(`/tasks/${task.id}` as Href)}
                  last={i === shownTasks.length - 1}
                />
              );
            })}
            {assigned.length > SHOWN ? (
              <MoreRow
                label={allTasks ? 'Show less' : `Show all ${assigned.length}`}
                onPress={() => setAllTasks((v) => !v)}
              />
            ) : null}
          </>
        )}
      </ListCard>

      <SectionHead title="Points" note={month} />
      <ListCard>
        {scores.isError && !scores.data ? (
          <LoadFailed what="their points" onRetry={() => void scores.refetch()} />
        ) : !scores.data ? (
          <View className="gap-6 p-4">
            <Skeleton height={40} />
            <Skeleton height={40} />
          </View>
        ) : entries.length === 0 ? (
          <EmptyState
            compact
            icon="award"
            tint="tintAmber"
            title="No entries this month."
            body="Tap Rate to add one."
          />
        ) : (
          <>
            {(allScores ? entries : entries.slice(0, SHOWN)).map((entry, i) => (
              <View key={entry.id}>
                {i ? <Divider /> : null}
                {/* "You" rather than the manager's own name: it's the difference between reading a record and
                    auditing one. */}
                <ScoreRow
                  entry={entry}
                  givenBy={entry.given_by_id === actor?.profile.id ? 'You' : (entry.given_by?.name ?? '')}
                />
              </View>
            ))}
            {entries.length > SHOWN ? (
              <MoreRow
                label={allScores ? 'Show less' : `Show all ${entries.length}`}
                onPress={() => setAllScores((v) => !v)}
              />
            ) : null}
          </>
        )}
      </ListCard>

      <SectionHead title="About" />
      <ListCard>
        {about.map(({ label, value, icon, url }, i) => (
          <InfoRow
            key={label}
            label={label}
            value={value}
            icon={icon}
            onPress={url ? () => openLink(url) : undefined}
            last={i === about.length - 1}
          />
        ))}
      </ListCard>
    </Page>
  );
}
