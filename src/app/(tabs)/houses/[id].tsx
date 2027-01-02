/** @jsxImportSource nativewind */
import { Pressable, Text, View } from 'react-native';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import Feather from '@expo/vector-icons/Feather';
import { useQueryClient } from '@tanstack/react-query';

import { Shortcuts } from '@/components/feature-grid';
import { HouseActivityCard, useHouseActivityPreview } from '@/components/house-activity';
import { houseMeta } from '@/components/house-row';
import { HouseSuppliesCard, HouseUnitsCard } from '@/components/house-stock';
import { StockPreviewCard, useStockPreview } from '@/components/stock-history';
import { TaskRow } from '@/components/task-row';
import { EmptyState, LoadFailed } from '@/components/ui/empty-state';
import { HeroTitle } from '@/components/ui/form-screen';
import { Glass } from '@/components/ui/glass';
import type { IconName } from '@/components/ui/icon';
import { Divider, HeroBar, ListCard, Page, RowIcon, SectionHead, StateCard } from '@/components/ui/page';
import { Skeleton } from '@/components/ui/skeleton';
import { SyncBanner } from '@/components/ui/sync-banner';
import { VaccineRow } from '@/components/vaccine-row';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useGetData, type Paginated } from '@/lib/api';
import { dayOfCycle, expectedCycleDays } from '@/lib/farm';
import { formatBatchCode, formatTime } from '@/lib/format';
import { activityStamp } from '@/lib/house-activity';
import { daysLeft, freshness, newestIso, type Freshness } from '@/lib/house-detail';
import { cycleProgress } from '@/lib/houses-summary';
import { goBack } from '@/lib/nav';
import { humanise } from '@/lib/profile-format';
import { dueLabel } from '@/lib/tasks-view';
import type { BatchHouseBalance, House, TaskAssignment } from '@/lib/types';
import { useNow } from '@/lib/use-now';
import { nextVaccine, type VaccineScheduleRow } from '@/lib/vaccine-schedule';

type Dated = { id: string; date?: string; recorded_at?: string };

const when = (row: Dated | undefined) => row?.date ?? row?.recorded_at ?? null;

const LOGS: {
  key: 'mortality' | 'feed' | 'weight' | 'environment' | 'treatment';
  label: string;
  path: string;
  icon: IconName;
}[] = [
  { key: 'mortality', label: 'Mortality', path: '/log/mortality', icon: 'alert-circle' },
  { key: 'feed', label: 'Feed', path: '/use-supplies', icon: 'package' },
  { key: 'weight', label: 'Weight', path: '/log/weight', icon: 'bar-chart-2' },
  { key: 'environment', label: 'Environment', path: '/log/environment', icon: 'thermometer' },
  { key: 'treatment', label: 'Treatment', path: '/log/treatment', icon: 'plus-square' },
];

/** docs/house-detail-redesign-design.md — the house you're standing in: its birds and cycle, what is
 *  still to log today, stock actions for this house, and its open tasks. */
export default function HouseDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  // Read once and refreshed on pull-down: new Date() during render is impure.
  const [now, setNow] = useNow();

  const houseQ = useGetData<House>(`/houses/${id}`, ['houses', id]);
  // Not `limit=1`: the server returns a house's balances newest-updated first with no quantity filter, so a
  // zero row (a batch moved out or fully lost) can sit ahead of the live one. Read a few and take the first
  // with birds in it, the same "running" rule as the Houses tab. Its own key: the log forms keep theirs.
  const balanceQ = useGetData<Paginated<BatchHouseBalance>>(
    `/batch-house-balances?house_id=${id}&limit=20`,
    ['batch-house-balances', 'house', id],
  );
  const house = houseQ.data;
  const balance = balanceQ.data?.results?.find((b) => b.quantity > 0) ?? null;
  const running = !!balance && balance.quantity > 0;
  const batchId = running && balance ? balance.batch_id : undefined;

  // Latest-record reads (limit=1, newest first server-side). Written longhand: wrapping useGetData in a
  // local helper would call a hook from a nested function.
  const mortality = useGetData<Paginated<Dated>>(`/mortality-logs?house_id=${id}&limit=1`, ['mortality-logs', 'latest', id]);
  const consumption = useGetData<Paginated<Dated>>(`/consumptions?house_id=${id}&for_home=false&limit=1`, ['consumptions', 'latest', id]);
  const weight = useGetData<Paginated<Dated>>(`/weight-records?house_id=${id}&limit=1`, ['weight-records', 'latest', id]);
  const environment = useGetData<Paginated<Dated>>(
    `/environment-records?house_id=${id}&limit=1`,
    ['environment-records', 'latest', id],
  );
  // Treatments are recorded per batch, not per house: the tile shows the batch's latest medication or vaccination.
  const medications = useGetData<Paginated<Dated>>(
    batchId ? `/medications?batch_id=${batchId}&limit=1` : '',
    ['medications', 'latest', batchId ?? 'none'],
    { enabled: !!batchId },
  );
  const vaccinations = useGetData<Paginated<Dated>>(
    batchId ? `/vaccinations?batch_id=${batchId}&limit=1` : '',
    ['vaccinations', 'latest', batchId ?? 'none'],
    { enabled: !!batchId },
  );
  const vaccinesQ = useGetData<VaccineScheduleRow[]>(
    batchId ? `/batch-vaccine-schedules?batch_id=${batchId}` : '',
    ['batch-vaccine-schedules', batchId ?? 'none'],
    { enabled: !!batchId },
  );
  const tasks = useGetData<Paginated<TaskAssignment>>(
    `/task-assignments?house_id=${id}&status=PENDING&limit=20`,
    ['task-assignments', 'house', id],
  );

  // The five latest draws, for the Used stock card. The sealed / in-use / supplies cards read their own.
  const used = useStockPreview('used', id);
  const activity = useHouseActivityPreview(id);
  const queryClient = useQueryClient();

  // Wait for BOTH the house and its birds: otherwise a house whose counts have not arrived reads "Empty".
  // `isPending`, not `isLoading`: offline with nothing cached a query is paused and `isLoading` is false.
  const ready = !houseQ.isPending && !balanceQ.isPending;
  const failed = (houseQ.isError && !houseQ.data) || (balanceQ.isError && !balanceQ.data);
  const offlineNoData =
    (houseQ.isPending && houseQ.fetchStatus === 'paused') ||
    (balanceQ.isPending && balanceQ.fetchStatus === 'paused');

  const refresh = () => {
    setNow(new Date());
    const refetches: Promise<unknown>[] = [houseQ, balanceQ, mortality, consumption, weight, environment, tasks, used, activity].map(
      (q) => q.refetch(),
    );
    refetches.push(
      queryClient.refetchQueries({ queryKey: ['stock-units', 'house', id] }),
      queryClient.refetchQueries({ queryKey: ['items'] }),
    );
    if (batchId) refetches.push(medications.refetch(), vaccinations.refetch(), vaccinesQ.refetch());
    return Promise.allSettled(refetches);
  };

  const lastLogged: Record<(typeof LOGS)[number]['key'], string | null> = {
    mortality: when(mortality.data?.results[0]),
    feed: when(consumption.data?.results[0]),
    weight: when(weight.data?.results[0]),
    environment: when(environment.data?.results[0]),
    treatment: newestIso(when(medications.data?.results[0]), when(vaccinations.data?.results[0])),
  };

  const withHouse = (path: string) => `${path}?house_id=${id}` as Href;
  const openTasks = tasks.data?.results ?? [];
  const vaccineRows = vaccinesQ.data ?? [];
  const startingDate = balance?.batch?.starting_date;
  const today = startingDate ? dayOfCycle(startingDate, now) : 0;
  const nextShot = nextVaccine(vaccineRows, today, id);
  const openVaccines = () => router.push(`/vaccines/${batchId}?house_id=${id}` as Href);

  if (!ready || failed || !house) {
    return (
      <Page hero={<HeroTitle title={house?.name ?? 'House'} leading="back" onLeave={goBack} />} onRefresh={refresh}>
        <SyncBanner />
        <StateCard>
          {offlineNoData ? (
            <EmptyState
              compact
              icon="wifi-off"
              tint="surfaceAlt"
              title="You're offline."
              body="This house loads when you're back online."
            />
          ) : !ready ? (
            <View className="gap-6 p-4">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} height={48} />
              ))}
            </View>
          ) : (
            <LoadFailed
              what="this house"
              onRetry={() => void Promise.all([houseQ.refetch(), balanceQ.refetch()])}
            />
          )}
        </StateCard>
      </Page>
    );
  }

  const batch = running ? balance?.batch : undefined;
  const expected = batch ? expectedCycleDays(batch) : 0;
  const progress = batch ? cycleProgress(today, expected) : null;

  const hero = (
    <>
      <HeroTitle title={house.name} subtitle={houseMeta(house)} leading="back" onLeave={goBack} />
      <Glass tone="hero" style={{ marginTop: Spacing.xxl, padding: Spacing.md }}>
        {running && balance ? (
          <>
            <Text className="font-body-semibold text-hero text-onHero">{balance.quantity.toLocaleString()}</Text>
            <View className="flex-row items-baseline justify-between gap-2">
              <Text className="font-body text-caption text-onHero">Live birds</Text>
              {batch ? (
                <Text className="font-body text-caption text-onHero">
                  {humanise(batch.breed)}, {formatBatchCode(batch.batch_code, balance.batch_id)}
                </Text>
              ) : null}
            </View>
            {progress ? (
              <View className="mt-4 gap-2">
                <HeroBar ratio={progress.ratio} />
                <View className="flex-row justify-between gap-2">
                  <Text className="font-body text-caption text-onHero">{progress.label}</Text>
                  <Text className="font-body-medium text-caption text-onHero">{daysLeft(today, expected).text}</Text>
                </View>
              </View>
            ) : null}
          </>
        ) : (
          <>
            <Text className="font-body-semibold text-figure text-onHero">Empty house</Text>
            <Text className="font-body text-caption text-onHero">Logging needs a batch in this house.</Text>
          </>
        )}
      </Glass>
    </>
  );

  return (
    <Page hero={hero} onRefresh={refresh}>
      <SyncBanner />

      {/* A row that opens a form which cannot submit is worse than no row: logging needs a batch. */}
      {running ? (
        <>
          <SectionHead title="Today's records" />
          <ListCard>
            {LOGS.map((log, i) => (
              <RecordRow
                key={log.key}
                label={log.label}
                icon={log.icon}
                freshness={freshness(lastLogged[log.key], now)}
                onPress={() => router.push(withHouse(log.path))}
                last={i === LOGS.length - 1}
              />
            ))}
          </ListCard>
        </>
      ) : null}

      {/* Stock actions straight after the records, above everything that loads late (vaccines, activity):
          they used to render first and then jump down under the worker's thumb. */}
      <SectionHead title="Stock" />
      <Shortcuts
        items={[
          { label: 'Move to house', icon: 'arrow-forward', href: `/scan/allocate?house_id=${id}` },
          { label: 'Use an item', icon: 'cube', href: `/scan/consume?house_id=${id}` },
          { label: 'Use supplies', icon: 'basket', href: `/use-supplies?house_id=${id}` },
        ]}
      />

      {/* Treatments are per batch, so the plan opens for the batch in this house, not the house. */}
      {batch && vaccineRows.length ? (
        <>
          <SectionHead title="Vaccines" action="See all" onAction={openVaccines} />
          <ListCard>
            {nextShot ? (
              <VaccineRow
                row={nextShot}
                today={today}
                startingDate={batch.starting_date}
                houseId={id}
                last
                onPress={
                  nextShot.day <= today
                    ? () =>
                        router.push(`/vaccines/confirm?id=${nextShot.id}&batch_id=${batchId}&house_id=${id}` as Href)
                    : openVaccines
                }
              />
            ) : (
              <Pressable
                onPress={openVaccines}
                accessibilityRole="button"
                className="flex-row items-center gap-4 p-4 active:bg-background"
              >
                <RowIcon icon="check" tone="success" />
                <Text className="flex-1 font-body-medium text-body text-ink">All vaccines done here</Text>
              </Pressable>
            )}
          </ListCard>
        </>
      ) : null}

      <HouseActivityCard houseId={id} results={activity.data?.results} stamp={(e) => activityStamp(e, now)} />

      {/* Each omitted entirely until there is something to show. What's here now, then what was used. */}
      <HouseUnitsCard houseId={id} section="sealed" />
      <HouseUnitsCard houseId={id} section="in-use" />
      <HouseUnitsCard houseId={id} section="equipment" />
      <HouseSuppliesCard houseId={id} />
      <StockPreviewCard kind="used" houseId={id} results={used.data?.results} />

      {openTasks.length > 0 ? (
        <>
          <SectionHead title="Open tasks" note={String(openTasks.length)} />
          <ListCard>
            {openTasks.map((task, i) => {
              const overdue = new Date(task.due_at).getTime() < now.getTime();
              return (
                <TaskRow
                  key={task.id}
                  // Every one is in this house, so the line under the title says who has it instead.
                  task={{ title: task.title, location_note: task.employee?.profile?.name ?? 'Unassigned', house: null }}
                  state={overdue ? 'overdue' : 'open'}
                  when={formatTime(task.due_at)}
                  note={dueLabel(task.due_at, now) || undefined}
                  onPress={() => router.push(`/tasks/${task.id}` as Href)}
                  last={i === openTasks.length - 1}
                />
              );
            })}
          </ListCard>
        </>
      ) : null}
    </Page>
  );
}

/** One thing to log, which also answers "has this been done today?": a check and the word, never colour alone. */
function RecordRow({
  label,
  icon,
  freshness: { text, today },
  onPress,
  last,
}: {
  label: string;
  icon: IconName;
  freshness: Freshness;
  onPress: () => void;
  last: boolean;
}) {
  const theme = useTheme();
  return (
    <>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`Log ${label.toLowerCase()}. ${text}`}
        className="flex-row items-center gap-4 px-4 py-2 active:bg-background"
      >
        <RowIcon icon={icon} />
        <Text className="flex-1 font-body-medium text-body text-ink">{label}</Text>
        {today ? <Feather name="check" size={16} color={theme.success} /> : null}
        <Text className={`font-body text-caption ${today ? 'text-success' : 'text-muted'}`}>{text}</Text>
        <Feather name="chevron-right" size={24} color={theme.muted} />
      </Pressable>
      {last ? null : <Divider />}
    </>
  );
}
