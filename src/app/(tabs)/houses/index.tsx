/** @jsxImportSource nativewind */
import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';

import { HouseRow, houseMeta } from '@/components/house-row';
import { EmptyState, LoadFailed } from '@/components/ui/empty-state';
import { HeroTitle } from '@/components/ui/form-screen';
import { Glass } from '@/components/ui/glass';
import { useHouseOptions } from '@/components/ui/house-picker';
import { HeroBar, ListCard, Page, StateCard } from '@/components/ui/page';
import { SegmentedToggle } from '@/components/ui/segmented-toggle';
import { Skeleton } from '@/components/ui/skeleton';
import { SyncBanner } from '@/components/ui/sync-banner';
import { Spacing } from '@/constants/theme';
import { buildHouseLines, filterHouses, summarizeHouses, type HouseFilter } from '@/lib/houses-summary';
import { goBack } from '@/lib/nav';
import { useAllBalances } from '@/lib/queries';

/** docs/houses-redesign-design.md — the farm at a glance, then a row per house. */
export default function HousesScreen() {
  const [filter, setFilter] = useState<HouseFilter>('ALL');

  const houses = useHouseOptions();
  const balances = useAllBalances();

  const lines = useMemo(
    // Spatial order (by house number), never by status: a worker's model of the farm is spatial.
    () => buildHouseLines(houses.data?.results ?? [], balances.data?.results ?? []),
    [houses.data?.results, balances.data?.results],
  );
  const summary = summarizeHouses(lines);
  const shown = filterHouses(lines, filter);

  // Wait for BOTH queries: houses without their bird counts would all read "Empty" and the figures 0.
  // `isPending` (no data yet), not `isLoading`: offline with nothing cached a query is paused, which
  // `isLoading` reports as "not loading" and would show "no houses" or every house as Empty.
  const ready = !houses.isPending && !balances.isPending;
  const failed = (houses.isError && !houses.data) || (balances.isError && !balances.data);
  const offlineNoData =
    (houses.isPending && houses.fetchStatus === 'paused') ||
    (balances.isPending && balances.fetchStatus === 'paused');
  const known = ready && !failed;

  const refresh = () => Promise.allSettled([houses.refetch(), balances.refetch()]);

  const hero = (
    <>
      <HeroTitle title="Houses" leading="back" onLeave={goBack} />
      <Glass tone="hero" style={{ marginTop: Spacing.xxl, padding: Spacing.md }}>
        <Text className="font-body-semibold text-hero text-onHero">{known ? summary.birds.toLocaleString() : '–'}</Text>
        <View className="mb-4 flex-row items-baseline justify-between gap-2">
          <Text className="font-body text-caption text-onHero">Live birds</Text>
          {known ? (
            <Text className="font-body text-caption text-onHero">
              {summary.running} of {summary.total} houses running
            </Text>
          ) : null}
        </View>
        <HeroBar ratio={known && summary.total ? summary.running / summary.total : 0} />
      </Glass>
    </>
  );

  return (
    <Page hero={hero} onRefresh={refresh}>
      <SyncBanner />

      {known && lines.length > 0 ? (
        <View className="my-6">
          <SegmentedToggle
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'ALL', label: `All ${summary.total}` },
              { value: 'RUNNING', label: `Running ${summary.running}` },
              { value: 'EMPTY', label: `Empty ${summary.empty}` },
            ]}
          />
        </View>
      ) : null}

      {offlineNoData ? (
        <StateCard>
          <EmptyState
            compact
            icon="wifi-off"
            tint="surfaceAlt"
            title="You're offline."
            body="Houses load when you're back online."
          />
        </StateCard>
      ) : failed ? (
        <StateCard>
          <LoadFailed what="houses" onRetry={() => void refresh()} />
        </StateCard>
      ) : !ready ? (
        <StateCard>
          <View className="gap-6 p-4">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} height={56} />
            ))}
          </View>
        </StateCard>
      ) : lines.length === 0 ? (
        <StateCard>
          <EmptyState
            compact
            icon="home"
            tint="surfaceAlt"
            title="No active houses."
            body="Houses are set up in the admin dashboard."
          />
        </StateCard>
      ) : (
        <ListCard>
          {shown.length === 0 ? (
            <EmptyState
              compact
              icon="filter"
              tint="surfaceAlt"
              title={`No ${filter === 'RUNNING' ? 'running' : 'empty'} houses.`}
              action={{ label: 'Show all', onPress: () => setFilter('ALL') }}
            />
          ) : (
            shown.map(({ house, balance }, i) => (
              <HouseRow
                key={house.id}
                id={house.id}
                name={house.name}
                balance={balance}
                meta={houseMeta(house)}
                last={i === shown.length - 1}
              />
            ))
          )}
        </ListCard>
      )}
    </Page>
  );
}
