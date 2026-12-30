/** @jsxImportSource nativewind */
import { useContext, useMemo, useState, type ReactNode } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { router, useIsFocused, type Href } from 'expo-router';
import Feather from '@expo/vector-icons/Feather';

import { SyncBanner } from '@/components/ui/sync-banner';
import { UpdateBanner } from '@/components/ui/update-banner';
import { FeatureGrid } from '@/components/feature-grid';
import { Glass } from '@/components/ui/glass';
import { Hero } from '@/components/ui/hero';
import { TabBarSpace } from '@/components/ui/screen';
import { Spacing, elevation } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { Avatar } from '@/components/ui/avatar';
import { Skeleton } from '@/components/ui/skeleton';
import { useTheme } from '@/hooks/use-theme';
import { useSession } from '@/lib/session';
import { can } from '@/lib/permissions';
import { useGetData, type Paginated } from '@/lib/api';
import { useActiveAlerts, useAllBalances } from '@/lib/queries';
import { useNow } from '@/lib/use-now';
import { triggerFlush } from '@/lib/use-outbox';
import { useQueryClient } from '@tanstack/react-query';
import { countByLevel, summarizeAlerts, unseenAlerts } from '@/lib/alerts-view';
import { useSeenAlerts } from '@/lib/use-seen-alerts';
import { useUnreadNotifications } from '@/lib/use-unread-notifications';
import { doneToday, dueLabel, groupTasks, taskHref } from '@/lib/tasks-view';
import { formatSignedPoints, formatTime } from '@/lib/format';
import { cycleProgress } from '@/lib/houses-summary';
import { humanise } from '@/lib/profile-format';
import { summarizeTeam, taskStatusLine, type MemberStat } from '@/lib/team-view';
import { dayOfCycle, expectedCycleDays, monthRange } from '@/lib/farm';
import type { BatchHouseBalance, Employee, TaskAssignment } from '@/lib/types';

// Styled with NativeWind classes (tailwind.config.js). The one thing that leads is the glass card on the blue
// header: tasks left, then birds and points. Everything below it is solid cards.

type ScoreEntry = { id: string; points: number; employee_id: string };

function greeting(now = new Date()): string {
  const h = now.getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

/** 9,812 stays whole; 12,400 becomes 12.4k so three figures fit one row. */
const compactCount = (n: number) => (n >= 10_000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k` : n.toLocaleString());

/** The shell: one scrolling column that starts with the blue header. The strip behind the phone's status bar
 *  stays blue while the page scrolls, so its white icons are always readable. */
function Page({ hero, children, onRefresh }: { hero: ReactNode; children?: ReactNode; onRefresh?: () => Promise<unknown> }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const tabSpace = useContext(TabBarSpace);
  const focused = useIsFocused();
  const [refreshing, setRefreshing] = useState(false);
  const pull = async () => {
    setRefreshing(true);
    // Offline a refetch can hang on the network for a long time: never hold the spinner past a few seconds.
    await Promise.race([onRefresh?.().catch(() => undefined), new Promise((ok) => setTimeout(ok, 8000))]);
    setRefreshing(false);
  };
  return (
    <View className="flex-1 bg-background">
      {focused ? <StatusBar style="light" /> : null}
      <View className="bg-hero" style={{ height: insets.top }} />
      <ScrollView
        contentContainerStyle={{ paddingBottom: tabSpace + Spacing.md }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          onRefresh ? (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void pull()}
              tintColor={theme.primary}
              colors={[theme.hero]}
            />
          ) : undefined
        }
      >
        <Hero>{hero}</Hero>
        <View className="px-4">{children}</View>
      </ScrollView>
    </View>
  );
}

/** A solid card for a list. The shadow sits on an outer view because the inner one clips its rows to the corners. */
function ListCard({ children }: { children: ReactNode }) {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  return (
    <View className="rounded bg-surface" style={elevation(scheme, 'card')}>
      <View className="overflow-hidden rounded">{children}</View>
    </View>
  );
}

/** The line between two rows, inset to the text. */
function Divider() {
  return <View className="mx-4 h-px bg-line" />;
}

/** A section's heading in the serif, with its one action on the right. */
function SectionHead({
  title,
  note,
  action,
  onAction,
}: {
  title: string;
  note?: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <View className="mb-2 mt-8 flex-row items-end justify-between">
      <View className="flex-row items-baseline gap-2">
        <Text className="font-heading text-title text-ink">{title}</Text>
        {note ? <Text className="font-body text-caption text-muted">{note}</Text> : null}
      </View>
      {action ? (
        <Pressable onPress={onAction} accessibilityRole="button" accessibilityLabel={action} hitSlop={16}>
          <Text className="font-body-semibold text-caption text-primary">{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Birds or Points: a second-level figure on the glass card. */
function HeroFigure({ value, label, onPress }: { value: string; label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${value}`}
      className="flex-1 p-4 active:opacity-70"
    >
      <Text className="font-body-bold text-figure text-onHero" numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text className="font-body text-caption text-onHero">{label}</Text>
    </Pressable>
  );
}

/** What needs a look, by urgency. A white card like the rest: only the icon and the critical count carry colour. */
function AlertStrip({ count, levels }: { count: number; levels: Record<'CRITICAL' | 'WARNING' | 'INFO', number> }) {
  const theme = useTheme();
  const critical = levels.CRITICAL > 0;
  const rest = [
    levels.WARNING ? `${levels.WARNING} ${levels.WARNING === 1 ? 'warning' : 'warnings'}` : null,
    levels.INFO ? `${levels.INFO} info` : null,
  ]
    .filter(Boolean)
    .join(', ');
  const title = `${count} active ${count === 1 ? 'alert' : 'alerts'}`;

  return (
    <View className="mt-6">
      <ListCard>
        <Pressable
          onPress={() => router.push('/alerts' as Href)}
          accessibilityRole="button"
          accessibilityLabel={[title, critical ? `${levels.CRITICAL} critical` : null, rest].filter(Boolean).join(', ')}
          className="flex-row items-center gap-4 p-4 active:bg-background"
        >
          <View
            className={`items-center justify-center rounded-control ${critical ? 'bg-errorFill' : 'bg-warningFill'}`}
            style={{ width: 48, height: 48 }}
          >
            <Feather name="alert-triangle" size={24} color={critical ? theme.critical : theme.warning} />
          </View>
          <View className="flex-1">
            <Text className="font-body-semibold text-body text-ink">{title}</Text>
            <Text className="font-body text-caption text-muted" numberOfLines={1}>
              {critical ? <Text className="font-body-semibold text-error">{levels.CRITICAL} critical</Text> : null}
              {critical && rest ? ', ' : null}
              {rest}
            </Text>
          </View>
          <Feather name="chevron-right" size={24} color={theme.muted} />
        </Pressable>
      </ListCard>
    </View>
  );
}

/** How far along something is: a house's cycle, a person's day. */
function Bar({ ratio, className }: { ratio: number; className: string }) {
  return (
    <View className="h-1 overflow-hidden rounded-full bg-line">
      <View className={`h-1 rounded-full ${className}`} style={{ width: `${Math.round(ratio * 100)}%` }} />
    </View>
  );
}

const STATUS_TAG = {
  critical: 'bg-errorFill text-error',
  ink: 'bg-background text-ink',
  success: 'bg-success/10 text-success',
  muted: 'text-muted',
} as const;

/** One person on the team: who they are, how their day is going, and their points this month. */
function TeamRow({ stat, last }: { stat: MemberStat; last: boolean }) {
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
              <Text className="font-body-semibold text-body text-ink" numberOfLines={1}>
                {member.profile.name}
              </Text>
              <Text className="font-body text-caption text-muted" numberOfLines={1}>
                {humanise(member.role)}, <Text className={stat.points < 0 ? 'text-error' : undefined}>{formatSignedPoints(stat.points)} points</Text>
              </Text>
            </View>
            <Text
              className={`overflow-hidden rounded-full font-body-semibold text-tab ${stat.total ? 'px-2 py-1' : ''} ${STATUS_TAG[status.tone]}`}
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

/** One running house: which day it is on, its birds, and how long until the planned sale. */
function HouseRow({ balance, last }: { balance: BatchHouseBalance; last: boolean }) {
  const theme = useTheme();
  const { batch, house } = balance;
  const day = batch ? dayOfCycle(batch.starting_date) : 0;
  const expected = batch ? expectedCycleDays(batch) : 0;
  const progress = batch ? cycleProgress(day, expected) : null;
  const away = Math.abs(expected - day);
  const days = `${away} ${away === 1 ? 'day' : 'days'}`;
  const toSale = progress?.over ? `${days} past the sale day` : away === 0 ? 'Sale day is today' : `${days} to sale`;

  return (
    <>
      <Pressable
        onPress={() => router.push(`/houses/${balance.house_id}` as Href, { withAnchor: true })}
        accessibilityRole="button"
        accessibilityLabel={`${house?.name ?? 'House'}, ${balance.quantity.toLocaleString()} birds${
          progress ? `, ${progress.label}, ${toSale}` : ''
        }`}
        className="flex-row items-center gap-4 p-4 active:bg-background"
      >
        <View className="items-center justify-center rounded-control bg-primary/10" style={{ width: 48, height: 56 }}>
          {progress ? (
            <>
              <Text className="font-body text-tab text-primary">Day</Text>
              <Text className="font-body-bold text-body text-primary">{day}</Text>
            </>
          ) : (
            <Feather name="home" size={24} color={theme.primary} />
          )}
        </View>
        <View className="flex-1 gap-2">
          <View className="flex-row items-baseline gap-2">
            <Text className="flex-1 font-body-semibold text-body text-ink" numberOfLines={1}>
              {house?.name ?? 'House'}
            </Text>
            <Text className="font-body-bold text-body text-ink">
              {balance.quantity.toLocaleString()} <Text className="font-body text-caption text-muted">birds</Text>
            </Text>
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

/** docs/layout/01-dashboard.md — the screen a worker opens by reflex. */
export default function DashboardScreen() {
  const theme = useTheme();
  const { employee, isLoading, refresh } = useSession();
  const queryClient = useQueryClient();
  const isManager = can(employee?.role, 'assign_task');
  // One stable "now" for groupTasks, moved on when Home comes into view or the app returns to the front.
  const [now, setNow] = useNow();
  const { from, to } = useMemo(() => monthRange(now), [now]);
  const day = now.toDateString();

  const endOfToday = useMemo(() => {
    const d = new Date(day);
    d.setHours(23, 59, 59, 999);
    return d.toISOString();
  }, [day]);

  // The day is in the key: a new day is a new list, not yesterday's shown until the refetch lands.
  const tasksQ = useGetData<Paginated<TaskAssignment>>(
    `/task-assignments?employee_id=${employee?.id ?? ''}&due_to=${endOfToday}&limit=50`,
    ['task-assignments', 'today', employee?.id ?? 'none', day],
    { enabled: !!employee },
  );

  const tasks = tasksQ.data;
  const balancesQ = useAllBalances();
  const balances = balancesQ.data;

  const scoresQ = useGetData<Paginated<ScoreEntry>>(
    `/performance-score-entries?employee_id=${employee?.id ?? ''}&date_from=${from}&date_to=${to}&status=ACTIVE&limit=100`,
    ['performance-score-entries', 'mtd', employee?.id ?? 'none', from],
    { enabled: !!employee },
  );
  const scores = scoresQ.data;

  // A manager's team card: everyone's tasks due by tonight and everyone's points this month. Same URLs and
  // keys as the Team screen, so the two share one cache.
  const { data: team } = useGetData<Paginated<Employee>>('/employees?limit=100', ['employees', 'all'], {
    enabled: isManager,
  });
  const { data: teamTasks } = useGetData<Paginated<TaskAssignment>>(
    `/task-assignments?due_to=${endOfToday}&limit=100`,
    ['task-assignments', 'team-today', day],
    { enabled: isManager },
  );
  const { data: teamScores } = useGetData<Paginated<ScoreEntry>>(
    `/performance-score-entries?date_from=${from}&date_to=${to}&status=ACTIVE&limit=100`,
    ['performance-score-entries', 'team-mtd', from],
    { enabled: isManager },
  );

  // Same URL and key as the Alerts screen, so the bell badge and the list agree.
  const { data: activeAlerts, refetch: refetchAlerts } = useActiveAlerts();
  const alertSummary = summarizeAlerts(activeAlerts?.results ?? [], activeAlerts?.total);
  // The bell counts only what this person hasn't opened the Alerts screen on yet; the strip below keeps the full total.
  const { seen } = useSeenAlerts();
  const newAlerts = seen ? unseenAlerts(activeAlerts?.results ?? [], seen).length : 0;
  const unreadNotifications = useUnreadNotifications();

  if (isLoading) return <View className="flex-1 bg-background" />;

  // Signed in but the profile didn't load (first launch offline, or a failed fetch).
  if (!employee) {
    return (
      <Page hero={<Text className="font-heading text-title text-onHero">ZeroD Farms</Text>}>
        <View className="mt-8 items-center gap-2 rounded bg-surface p-6">
          <Feather name="user" size={28} color={theme.muted} />
          <Text className="font-body-semibold text-body text-ink">{"Couldn't load your profile."}</Text>
          <Text className="font-body text-caption text-muted">Check your connection and try again.</Text>
          <Pressable
            onPress={() => void refresh().catch(() => undefined)}
            accessibilityRole="button"
            className="mt-2 min-h-tap items-center justify-center self-stretch rounded-control bg-primary active:opacity-80"
          >
            <Text className="font-body-semibold text-body text-onPrimary">Try again</Text>
          </Pressable>
        </View>
      </Page>
    );
  }

  const all = tasks?.results ?? [];
  const groups = groupTasks(all, now);
  const pendingCount = groups.overdue.length + groups.today.length;
  // Overdue first, then what is still due today, then what is finished — a worker wants proof of
  // what they finished, but never above what is left. docs/layout/01-dashboard.md.
  const finished = doneToday(groups.done, now);
  const ordered = [...groups.overdue, ...groups.today, ...finished].slice(0, 5);
  const doneCount = finished.length;
  const total = pendingCount + doneCount;

  const points = (scores?.results ?? []).reduce((sum, s) => sum + s.points, 0);
  const activeBalances = (balances?.results ?? []).filter((b) => b.quantity > 0);
  const birds = activeBalances.reduce((sum, b) => sum + b.quantity, 0);
  const teamSummary = summarizeTeam(team?.results ?? [], teamTasks?.results ?? [], teamScores?.results ?? [], now, employee.id);

  // Until the first answer, figures are unknown, not zero: "0 Tasks left" and "Nothing assigned today"
  // while loading told a worker their day was empty.
  const tasksUnknown = !tasks;
  const tasksFailed = tasksQ.isError && !tasks;
  const figure = (value: string, known: boolean) => (known ? value : '–');

  // Pull-down means "sync now" to a worker: send anything queued as well as reloading the figures.
  const refreshAll = () => {
    setNow(new Date());
    return Promise.allSettled([
      triggerFlush(queryClient),
      tasksQ.refetch(),
      balancesQ.refetch(),
      scoresQ.refetch(),
      refetchAlerts(),
      refresh(),
    ]);
  };

  const openTask = (task: TaskAssignment) => {
    router.push(taskHref(task) as Href);
  };

  const badge = newAlerts + unreadNotifications;

  const hero = (
    <>
      <View className="flex-row items-center justify-between gap-4">
        <View className="flex-1">
          <Text className="font-body text-caption text-onHero">{greeting()}</Text>
          <Text className="font-heading text-title text-onHero" numberOfLines={2}>
            {employee.profile.name}
          </Text>
        </View>
        <Glass tone="hero">
          <Pressable
            onPress={() => router.push('/notifications' as Href)}
            accessibilityRole="button"
            accessibilityLabel={badge ? `Inbox, ${badge} new` : 'Inbox'}
            className="h-icon w-icon items-center justify-center active:opacity-70"
          >
            <Feather name="bell" size={24} color={theme.onHero} />
          </Pressable>
          {badge > 0 ? (
            <View
              pointerEvents="none"
              className={`absolute -right-1 -top-1 min-w-[24px] items-center rounded-full px-1 py-px ${
                alertSummary.critical && newAlerts > 0 ? 'bg-error' : 'bg-warningFill'
              }`}
            >
              <Text
                className={`font-body-bold text-tab ${alertSummary.critical && newAlerts > 0 ? 'text-surface' : 'text-warning'}`}
              >
                {badge > 9 ? '9+' : badge}
              </Text>
            </View>
          ) : null}
        </Glass>
      </View>

      {/* The day at a glance. Tasks left leads; birds and points come second. */}
      <Glass tone="hero" style={{ marginTop: Spacing.xxl }}>
        <Pressable
          onPress={() => router.push('/tasks' as Href)}
          accessibilityRole="button"
          accessibilityLabel={`Tasks left, ${figure(String(pendingCount), !tasksUnknown)}${
            groups.overdue.length ? `, ${groups.overdue.length} overdue` : ''
          }`}
          className="p-4 active:opacity-70"
        >
          <Text className="font-body-bold text-hero text-onHero">{figure(String(pendingCount), !tasksUnknown)}</Text>
          <View className="flex-row items-baseline justify-between gap-2">
            <Text className="font-body text-caption text-onHero">
              Tasks left
              {groups.overdue.length ? <Text className="font-body-bold">{`, ${groups.overdue.length} overdue`}</Text> : null}
            </Text>
            {total ? <Text className="font-body text-caption text-onHero">{`${doneCount} of ${total} done`}</Text> : null}
          </View>
          {total ? (
            <View className="mt-4 h-bar overflow-hidden rounded-full bg-onHero/30">
              <View className="h-bar rounded-full bg-onHero" style={{ width: `${(doneCount / total) * 100}%` }} />
            </View>
          ) : null}
        </Pressable>
        <View className="mx-4 h-px bg-onHero/30" />
        <View className="flex-row">
          <HeroFigure value={figure(compactCount(birds), !!balances)} label="Birds" onPress={() => router.push('/houses')} />
          <HeroFigure
            value={figure(formatSignedPoints(points), !!scores)}
            label="Points"
            onPress={() => router.push('/performance')}
          />
        </View>
      </Glass>
    </>
  );

  return (
    <Page hero={hero} onRefresh={refreshAll}>
      <SyncBanner />
      <UpdateBanner />

      {alertSummary.count > 0 && <AlertStrip count={alertSummary.count} levels={countByLevel(activeAlerts?.results ?? [])} />}

      <SectionHead
        title="Today"
        note={now.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
        action="All tasks"
        onAction={() => router.push('/tasks' as Href)}
      />
      <ListCard>
        {tasksFailed ? (
          <View className="items-center gap-1 px-4 py-8">
            <Feather name="wifi-off" size={28} color={theme.muted} />
            <Text className="mt-2 font-body-semibold text-body text-ink">{"Couldn't load today's tasks."}</Text>
            <Pressable
              onPress={() => void tasksQ.refetch()}
              accessibilityRole="button"
              hitSlop={8}
              className="mt-2 min-h-tap justify-center px-4"
            >
              <Text className="font-body-semibold text-caption text-primary">Try again</Text>
            </Pressable>
          </View>
        ) : tasksUnknown ? (
          <View className="gap-4 p-4">
            <Skeleton height={20} width="70%" />
            <Skeleton height={20} width="55%" />
          </View>
        ) : ordered.length === 0 ? (
          <View className="items-center gap-1 px-4 py-8">
            <Feather name="check-circle" size={28} color={theme.success} />
            <Text className="mt-2 font-body-semibold text-body text-ink">Nothing assigned today.</Text>
            <Text className="font-body text-caption text-muted">Use the + button below to log anything.</Text>
          </View>
        ) : (
          ordered.map((task, i) => {
            const done = task.status === 'DONE';
            const overdue = groups.overdue.includes(task);
            const last = i === ordered.length - 1;
            const where = [task.house?.name, task.location_note].filter(Boolean).join(', ');
            return (
              <View key={task.id}>
                <Pressable
                  onPress={done ? undefined : () => openTask(task)}
                  disabled={done}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: done }}
                  className="min-h-row flex-row items-center gap-4 px-4 py-2 active:bg-background"
                >
                  <Feather
                    name={done ? 'check-circle' : overdue ? 'alert-circle' : 'circle'}
                    size={24}
                    color={done ? theme.success : overdue ? theme.critical : theme.muted}
                  />
                  <View className="flex-1">
                    <Text className={`font-body-semibold text-body ${done ? 'text-muted' : 'text-ink'}`}>{task.title}</Text>
                    {where ? (
                      <Text className="font-body text-caption text-muted" numberOfLines={1}>
                        {where}
                      </Text>
                    ) : null}
                  </View>
                  <View className="items-end">
                    <Text className={`font-body-semibold text-body ${done ? 'text-muted' : 'text-ink'}`}>
                      {formatTime(task.due_at)}
                    </Text>
                    {done ? <Text className="font-body-semibold text-caption text-success">Done</Text> : null}
                    {overdue ? (
                      <Text className="font-body-semibold text-caption text-error">
                        Overdue, {dueLabel(task.due_at, now).toLowerCase()}
                      </Text>
                    ) : null}
                  </View>
                </Pressable>
                {last ? null : <Divider />}
              </View>
            );
          })
        )}
        {total > ordered.length && (
          <Pressable
            onPress={() => router.push('/tasks' as Href)}
            accessibilityRole="button"
            className="min-h-tap items-center justify-center border-t border-line active:bg-background"
          >
            <Text className="font-body-semibold text-caption text-primary">See all {total} tasks</Text>
          </Pressable>
        )}
      </ListCard>

      <FeatureGrid isManager={isManager} />

      <SectionHead
        title="Houses"
        note={`${activeBalances.length} running`}
        action="See all"
        onAction={() => router.push('/houses')}
      />
      <ListCard>
        {!balances ? (
          <View className="gap-4 p-4">
            <Skeleton height={20} width="60%" />
            <Skeleton height={20} width="45%" />
          </View>
        ) : activeBalances.length === 0 ? (
          <View className="items-center gap-2 px-4 py-8">
            <Feather name="home" size={28} color={theme.muted} />
            <Text className="font-body-semibold text-body text-ink">No running batches.</Text>
          </View>
        ) : (
          activeBalances
            .slice(0, 6)
            .map((balance, i) => (
              <HouseRow key={balance.id} balance={balance} last={i === Math.min(activeBalances.length, 6) - 1} />
            ))
        )}
      </ListCard>

      {isManager && teamSummary.members.length > 0 && (
        <>
          <SectionHead
            title="Team"
            note={`${teamSummary.onShift} on shift`}
            action="See all"
            onAction={() => router.push('/team')}
          />
          <ListCard>
            {teamSummary.members.slice(0, 4).map((stat, i) => (
              <TeamRow key={stat.member.id} stat={stat} last={i === Math.min(teamSummary.members.length, 4) - 1} />
            ))}
            {teamSummary.members.length > 4 && (
              <Pressable
                onPress={() => router.push('/team')}
                accessibilityRole="button"
                className="min-h-tap items-center justify-center border-t border-line active:bg-background"
              >
                <Text className="font-body-semibold text-caption text-primary">See all {teamSummary.members.length} people</Text>
              </Pressable>
            )}
          </ListCard>
        </>
      )}
    </Page>
  );
}
