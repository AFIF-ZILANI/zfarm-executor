/** @jsxImportSource nativewind */
import { Fragment } from 'react';
import { Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useInfiniteQuery } from '@tanstack/react-query';

import { ActivityRow, useFixUsage } from '@/components/house-activity';
import { Button } from '@/components/ui/button';
import { EmptyState, LoadFailed } from '@/components/ui/empty-state';
import { HeroTitle } from '@/components/ui/form-screen';
import { ListCard, Page, SectionHead, StateCard } from '@/components/ui/page';
import { Skeleton } from '@/components/ui/skeleton';
import { apiFetch, useGetData, type Paginated } from '@/lib/api';
import { activityTime, groupByDay, type ActivityEntry } from '@/lib/house-activity';
import { goBack } from '@/lib/nav';
import type { House } from '@/lib/types';
import { useNow } from '@/lib/use-now';

const PAGE = 30;

/** houses/:id/activity -- everything recorded in the house, newest first, under a heading per farm day. */
export default function HouseActivityScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  // Read once per mount and on pull-down: `new Date()` during render is impure.
  const [now, setNow] = useNow();
  const onFix = useFixUsage();

  const houseQ = useGetData<House>(`/houses/${id}`, ['houses', id]);
  const listQ = useInfiniteQuery({
    queryKey: ['house-activity', id, 'all'],
    queryFn: ({ pageParam }) =>
      apiFetch<Paginated<ActivityEntry>>(`/houses/${id}/activity?page=${pageParam}&limit=${PAGE}`),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
  });

  const entries = listQ.data?.pages.flatMap((p) => p.results) ?? [];
  const total = listQ.data?.pages[0]?.total ?? 0;
  const groups = groupByDay(entries, now);

  const refresh = () => {
    setNow(new Date());
    return Promise.allSettled([houseQ.refetch(), listQ.refetch()]);
  };

  return (
    <Page
      hero={<HeroTitle title="Activity" subtitle={houseQ.data?.name} leading="back" onLeave={goBack} />}
      onRefresh={refresh}
    >
      {listQ.isPending ? (
        <StateCard>
          <View className="gap-6 p-4">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} height={48} />
            ))}
          </View>
        </StateCard>
      ) : listQ.isError && !listQ.data ? (
        <StateCard>
          <LoadFailed what="the activity" onRetry={() => void listQ.refetch()} />
        </StateCard>
      ) : entries.length === 0 ? (
        <StateCard>
          <EmptyState
            compact
            icon="activity"
            tint="surfaceAlt"
            title="Nothing recorded here yet."
            body="Deaths, supplies used, weights, readings and moves in this house show up here."
          />
        </StateCard>
      ) : (
        <>
          {groups.map((g) => (
            <Fragment key={g.label}>
              <SectionHead title={g.label} note={String(g.entries.length)} />
              <ListCard>
                {g.entries.map((e, i) => (
                  <ActivityRow
                    key={`${e.kind}:${e.id}`}
                    entry={e}
                    stamp={activityTime(e)}
                    last={i === g.entries.length - 1}
                    onPress={onFix(e)}
                  />
                ))}
              </ListCard>
            </Fragment>
          ))}
          <Text className="my-4 text-center font-body text-caption text-muted">
            {entries.length} of {total}
          </Text>
          {listQ.hasNextPage ? (
            <Button
              variant="ghost"
              label="Show more"
              block
              loading={listQ.isFetchingNextPage}
              onPress={() => void listQ.fetchNextPage()}
            />
          ) : null}
        </>
      )}
    </Page>
  );
}
