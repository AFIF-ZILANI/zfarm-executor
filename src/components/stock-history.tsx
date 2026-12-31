/** @jsxImportSource nativewind */
import { useState } from 'react';
import { Text, View } from 'react-native';
import { router, useLocalSearchParams, type Href } from 'expo-router';

import { Button } from '@/components/ui/button';
import { EmptyState, LoadFailed } from '@/components/ui/empty-state';
import { HeroTitle } from '@/components/ui/form-screen';
import { Glass } from '@/components/ui/glass';
import type { IconName } from '@/components/ui/icon';
import { ItemPicker } from '@/components/ui/item-picker';
import { Divider, HeroFigure, HeroRule, ListCard, Page, RowIcon, SectionHead } from '@/components/ui/page';
import { PillSelect } from '@/components/ui/pill-select';
import { Skeleton } from '@/components/ui/skeleton';
import { Spacing } from '@/constants/theme';
import { useGetData, type Paginated } from '@/lib/api';
import { formatRelative } from '@/lib/format';
import { goBack } from '@/lib/nav';
import {
  RANGES,
  allocationRow,
  consumptionRow,
  rangeFrom,
  summaryWindows,
  type ActivityRowData,
  type Range,
} from '@/lib/stock-history';
import type { House, HouseAllocation, HouseConsumption, Item, StockActivitySummary } from '@/lib/types';
import { useNow } from '@/lib/use-now';

export type StockKind = 'allocated' | 'used';

/** Everything that differs between the two histories. The pages themselves are identical. */
const KINDS = {
  allocated: {
    title: 'Move-in history',
    path: '/stock-house-allocations',
    icon: 'arrow-down-circle' as IconName,
    toRow: (r: HouseAllocation) => allocationRow(r),
    empty: { title: 'Nothing allocated yet.', body: 'Units moved into this house show up here.' },
    kpis: { total: 'Units in', today: 'Today', week: '7 days' },
  },
  used: {
    title: 'Used stock',
    path: '/consumptions',
    icon: 'box' as IconName,
    toRow: (r: HouseConsumption) => consumptionRow(r),
    empty: { title: 'Nothing used yet.', body: 'Stock drawn in this house shows up here.' },
    kpis: { total: 'Draws', today: 'Today', week: '7 days' },
  },
} as const;

const PAGE = 20;
const MAX = 100; // the server caps a page at 100

function toRows(kind: StockKind, results: (HouseAllocation | HouseConsumption)[] | undefined): ActivityRowData[] {
  if (!results) return [];
  return kind === 'allocated'
    ? (results as HouseAllocation[]).map(allocationRow)
    : (results as HouseConsumption[]).map(consumptionRow);
}

/** The rows, newest first. The same row on the house screen and the full page. */
function ActivityRows({ kind, rows }: { kind: StockKind; rows: ActivityRowData[] }) {
  return (
    <ListCard>
      {rows.map((row, i) => (
        <View key={row.id}>
          {i ? <Divider /> : null}
          <View className="flex-row items-center gap-4 p-4">
            <RowIcon icon={KINDS[kind].icon} />
            <View className="flex-1">
              <Text className="font-body-medium text-body text-ink" numberOfLines={1}>
                {row.title}
              </Text>
              <Text className="font-body text-caption text-muted" numberOfLines={1}>
                {row.subtitle}
              </Text>
            </View>
            <Text className="font-body text-caption text-muted">{formatRelative(row.at)}</Text>
          </View>
        </View>
      ))}
    </ListCard>
  );
}

/** The house screen's section: the five latest rows and a way into the full page. Renders nothing
 *  until there is something to show, so an unused house isn't cluttered with empty cards. */
export function StockPreviewCard({
  kind,
  houseId,
  results,
}: {
  kind: StockKind;
  houseId: string;
  results: (HouseAllocation | HouseConsumption)[] | undefined;
}) {
  const rows = toRows(kind, results);
  if (rows.length === 0) return null;
  const slug = kind === 'allocated' ? 'allocation-history' : 'used-stocks';

  return (
    <>
      <SectionHead
        title={KINDS[kind].title}
        action="See all"
        onAction={() => router.push(`/houses/${houseId}/${slug}` as Href)}
      />
      <ActivityRows kind={kind} rows={rows} />
    </>
  );
}

/** The latest five for the house screen. Written as a hook so the screen can refresh it with the rest. */
export function useStockPreview(kind: StockKind, houseId: string) {
  return useGetData<Paginated<HouseAllocation | HouseConsumption>>(
    `${KINDS[kind].path}?house_id=${houseId}&limit=5`,
    ['house-stock', kind, houseId, 'preview'],
  );
}

type TypeFilter = 'all' | 'ALLOCATION' | 'REALLOCATION';
const TYPES: { value: TypeFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'ALLOCATION', label: 'Allocated' },
  { value: 'REALLOCATION', label: 'Moved in' },
];

/** houses/:id/allocated-stocks and houses/:id/used-stocks: KPIs, filters, then every row. */
export function StockHistoryScreen({ kind }: { kind: StockKind }) {
  const cfg = KINDS[kind];
  const { id } = useLocalSearchParams<{ id: string }>();

  // Read once per mount and on pull-down: `new Date()` during render is impure.
  const [now, setNow] = useNow();
  const [range, setRange] = useState<Range>('all');
  const [type, setType] = useState<TypeFilter>('all');
  const [item, setItem] = useState<Item | null>(null);
  const [limit, setLimit] = useState(PAGE);

  const windows = summaryWindows(now);
  const from = rangeFrom(range, now);

  const params = new URLSearchParams({ house_id: id, limit: String(limit) });
  if (from) params.set('occurred_from', from);
  if (item) params.set('item_id', item.id);
  if (kind === 'allocated' && type !== 'all') params.set('type', type);

  const houseQ = useGetData<House>(`/houses/${id}`, ['houses', id]);
  const summaryQ = useGetData<StockActivitySummary>(
    `${cfg.path}/summary?house_id=${id}&today_from=${encodeURIComponent(windows.today_from)}&week_from=${encodeURIComponent(windows.week_from)}`,
    ['house-stock', kind, id, 'summary', windows.today_from],
  );
  const listQ = useGetData<Paginated<HouseAllocation | HouseConsumption>>(
    `${cfg.path}?${params.toString()}`,
    ['house-stock', kind, id, 'list', range, type, item?.id ?? 'any', limit, now.toDateString()],
  );

  const rows = toRows(kind, listQ.data?.results);
  const total = listQ.data?.total ?? 0;
  const filtered = range !== 'all' || type !== 'all' || item !== null;
  const summary = summaryQ.data;

  const reset = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setLimit(PAGE);
  };

  const refresh = () => {
    setNow(new Date());
    return Promise.allSettled([houseQ.refetch(), summaryQ.refetch(), listQ.refetch()]);
  };

  const figure = (n: number | undefined) => (n === undefined ? '–' : n.toLocaleString());
  const hero = (
    <>
      <HeroTitle title={cfg.title} subtitle={houseQ.data?.name} leading="back" onLeave={goBack} />
      <Glass tone="hero" style={{ marginTop: Spacing.xxl }}>
        <View className="flex-row">
          <HeroFigure value={figure(summary?.today)} label={cfg.kpis.today} />
          <HeroRule />
          <HeroFigure value={figure(summary?.week)} label={cfg.kpis.week} />
          <HeroRule />
          <HeroFigure value={figure(summary?.total)} label={cfg.kpis.total} />
        </View>
        {summary?.last_at ? (
          <Text className="px-4 pb-4 font-body text-caption text-onHero">
            {summary.items} different {summary.items === 1 ? 'item' : 'items'}, last {formatRelative(summary.last_at)}
          </Text>
        ) : null}
      </Glass>
    </>
  );

  return (
    <Page hero={hero} onRefresh={refresh}>
      <View className="mt-6 gap-4">
        <PillSelect options={RANGES} value={range} onChange={reset(setRange)} />
        {kind === 'allocated' ? <PillSelect options={TYPES} value={type} onChange={reset(setType)} /> : null}
        <ItemPicker
          value={item}
          onChange={reset(setItem)}
          onClear={() => reset(setItem)(null)}
          placeholder="All items"
        />
      </View>

      <SectionHead
        title={filtered ? 'Matching' : 'All'}
        note={listQ.data ? `${rows.length} of ${total}` : undefined}
      />

      {listQ.isPending ? (
        <ListCard>
          <View className="gap-6 p-4">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} height={48} />
            ))}
          </View>
        </ListCard>
      ) : listQ.isError && !listQ.data ? (
        <ListCard>
          <LoadFailed what="this history" onRetry={() => void listQ.refetch()} />
        </ListCard>
      ) : rows.length === 0 ? (
        <ListCard>
          <EmptyState
            compact
            icon={cfg.icon}
            tint="surfaceAlt"
            title={filtered ? 'Nothing matches these filters.' : cfg.empty.title}
            body={filtered ? 'Try a wider range or another item.' : cfg.empty.body}
          />
        </ListCard>
      ) : (
        <>
          <ActivityRows kind={kind} rows={rows} />
          {rows.length < total && limit < MAX ? (
            <Button
              variant="ghost"
              label="Show more"
              block
              onPress={() => setLimit((l) => Math.min(MAX, l + PAGE))}
            />
          ) : null}
          {rows.length < total && limit >= MAX ? (
            <Text className="mt-4 text-center font-body text-caption text-muted">
              Showing the latest {MAX}. Narrow the range or pick an item to see older ones.
            </Text>
          ) : null}
        </>
      )}
    </Page>
  );
}
