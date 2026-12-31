/** @jsxImportSource nativewind */
import { Text, View } from 'react-native';
import { router, useLocalSearchParams, type Href } from 'expo-router';

import { EmptyState, LoadFailed } from '@/components/ui/empty-state';
import { HeroTitle } from '@/components/ui/form-screen';
import { ListCard, Page, SectionHead, StateCard } from '@/components/ui/page';
import { Skeleton } from '@/components/ui/skeleton';
import { VaccineRow } from '@/components/vaccine-row';
import { useGetData } from '@/lib/api';
import { dayOfCycle } from '@/lib/farm';
import { formatBatchCode } from '@/lib/format';
import { goBack } from '@/lib/nav';
import type { Batch } from '@/lib/types';
import { groupRows, type VaccineScheduleRow } from '@/lib/vaccine-schedule';

/** docs/superpowers/specs/2026-10-31-vaccine-schedule-design.md — the batch's vaccine plan as the worker in
 *  this house reads it: what's theirs to confirm now, what's coming, what's done. Read-only apart from
 *  opening a due vaccine to confirm it; planning changes are made on the web. */
export default function VaccineScheduleScreen() {
  // house_id: the house this was opened from -- the only one this screen can confirm for.
  const { batchId, house_id } = useLocalSearchParams<{ batchId: string; house_id?: string }>();
  const batchQ = useGetData<Batch>(`/batches/${batchId}`, ['batches', batchId]);
  const rowsQ = useGetData<VaccineScheduleRow[]>(`/batch-vaccine-schedules?batch_id=${batchId}`, [
    'batch-vaccine-schedules',
    batchId,
  ]);
  const batch = batchQ.data;
  const rows = rowsQ.data ?? [];
  const today = batch ? dayOfCycle(batch.starting_date) : 0;
  const groups = groupRows(rows, today, house_id);
  const houseName = rows[0]?.houses.find((h) => h.id === house_id)?.name;
  const canConfirm = batch?.status === 'RUNNING' && !!house_id;
  const refetch = () => Promise.allSettled([rowsQ.refetch(), batchQ.refetch()]);

  const section = (title: string, list: VaccineScheduleRow[], confirmable: boolean) =>
    list.length ? (
      <>
        <SectionHead title={title} note={String(list.length)} />
        <ListCard>
          {list.map((row, i) => (
            <VaccineRow
              key={row.id}
              row={row}
              today={today}
              startingDate={batch!.starting_date}
              houseId={house_id}
              last={i === list.length - 1}
              onPress={
                confirmable
                  ? () => router.push(`/vaccines/confirm?id=${row.id}&batch_id=${batchId}&house_id=${house_id}` as Href)
                  : undefined
              }
            />
          ))}
        </ListCard>
      </>
    ) : null;

  const hero = (
    <HeroTitle
      title="Vaccines"
      subtitle={batch ? [houseName ?? formatBatchCode(batch.batch_code, batch.id), `Day ${today}`].join(', ') : undefined}
      leading="back"
      onLeave={goBack}
    />
  );

  return (
    <Page hero={hero} onRefresh={refetch}>
      {(rowsQ.isError && !rowsQ.data) || (batchQ.isError && !batch) ? (
        <StateCard>
          <LoadFailed what="the vaccine schedule" onRetry={() => void refetch()} />
        </StateCard>
      ) : !rowsQ.data || !batch ? (
        <StateCard>
          <View className="gap-6 p-4">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} height={56} />
            ))}
          </View>
        </StateCard>
      ) : rows.length === 0 ? (
        <StateCard>
          <EmptyState
            compact
            icon="calendar"
            tint="surfaceAlt"
            title="No vaccine schedule yet."
            body="An admin adds it from the batch on the dashboard."
          />
        </StateCard>
      ) : (
        <>
          {section('Due now', groups.due, canConfirm)}
          {groups.due.length && canConfirm ? (
            <Text className="mt-2 px-4 font-body text-caption text-muted">
              Tap a vaccine to confirm it with the bottles you used.
            </Text>
          ) : null}
          {section('Upcoming', groups.upcoming, false)}
          {section('Done', groups.done, false)}
        </>
      )}
    </Page>
  );
}
