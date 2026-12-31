/** @jsxImportSource nativewind */
import { useMemo } from 'react';
import { Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';

import { EmptyState, LoadFailed } from '@/components/ui/empty-state';
import { HeroTitle } from '@/components/ui/form-screen';
import { Glass } from '@/components/ui/glass';
import { Bar, Divider, HeroBar, ListCard, Page, RowIcon, SectionHead, StateCard } from '@/components/ui/page';
import { Skeleton } from '@/components/ui/skeleton';
import { SyncBanner } from '@/components/ui/sync-banner';
import { Spacing } from '@/constants/theme';
import { useGetAllPages, useGetData } from '@/lib/api';
import { goBack } from '@/lib/nav';
import { humanise } from '@/lib/profile-format';
import {
  formatStock,
  groupLocations,
  levelRatio,
  reorderGap,
  stockFigure,
  stockState,
  summarizeStock,
  type StockRow,
} from '@/lib/stock-summary';
import type { Item } from '@/lib/types';

type Place = { name: string; type: string; balance: number };

/** docs/navigation-redesign-design.md Phase 4 — one item: total, how it stands against its reorder level, and where it is. Read-only. */
export default function StockItemScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();

  // Same URLs and keys as the Stock tab, so this opens instantly from its cache.
  const items = useGetAllPages<Item>('/items?is_active=true', ['items', 'active']);
  const rows = useGetData<StockRow[]>('/items/stock-by-location', ['items', 'stock-by-location']);

  const line = useMemo(
    () => summarizeStock(items.data?.results ?? [], rows.data ?? []).find((l) => l.item.id === id),
    [items.data, rows.data, id],
  );

  const refresh = () => Promise.allSettled([items.refetch(), rows.refetch()]);

  const loading = (items.isPending && !items.data) || (rows.isPending && !rows.data);
  const failed = (items.isError && !items.data) || (rows.isError && !rows.data);
  const groups = line ? groupLocations(line) : null;
  const state = line ? stockState(line) : 'OK';
  const gap = line ? reorderGap(line) : null;
  const total = line ? stockFigure(line.balance, line.item) : null;
  const ratio = line ? levelRatio(line) : null;

  const places = (title: string, list: Place[], icon: 'archive' | 'home') =>
    list.length === 0 || !line ? null : (
      <>
        <SectionHead title={title} note={String(list.length)} />
        <ListCard>
          {list.map((l, i) => {
            const held = stockFigure(l.balance, line.item);
            return (
              <View key={`${l.type}-${l.name}`}>
                {i ? <Divider /> : null}
                <View
                  accessible
                  accessibilityLabel={`${l.name}, ${formatStock(l.balance, line.item)}`}
                  className="flex-row items-center gap-4 p-4"
                >
                  <RowIcon icon={icon} />
                  <View className="flex-1 gap-2">
                    <View className="flex-row items-baseline gap-2">
                      <Text className="flex-1 font-body-medium text-body text-ink" numberOfLines={2}>
                        {l.name}
                      </Text>
                      <Text className="font-body-semibold text-body text-ink">
                        {held.main} <Text className="font-body text-caption text-muted">{held.sub}</Text>
                      </Text>
                    </View>
                    {/* This place's share of everything there is. */}
                    <Bar ratio={line.balance > 0 ? Math.max(0, Math.min(1, l.balance / line.balance)) : 0} />
                  </View>
                </View>
              </View>
            );
          })}
        </ListCard>
      </>
    );

  const hero = (
    <>
      <HeroTitle
        title={line?.item.name ?? 'Item'}
        subtitle={line ? humanise(line.item.category) : undefined}
        leading="back"
        onLeave={goBack}
      />
      {line && total ? (
        <Glass tone="hero" style={{ marginTop: Spacing.xxl, padding: Spacing.md }}>
          <View className="flex-row items-center gap-2">
            <Text className="flex-1 font-body-semibold text-hero text-onHero" numberOfLines={1} adjustsFontSizeToFit>
              {total.main}
            </Text>
            {state === 'OK' ? null : (
              <Text
                className={`overflow-hidden rounded-full px-2 py-1 font-body-medium text-tab ${
                  state === 'OUT' ? 'bg-errorFill text-error' : 'bg-warningFill text-warning'
                }`}
              >
                {state === 'OUT' ? 'Out of stock' : 'Running low'}
              </Text>
            )}
          </View>
          <Text className="font-body text-caption text-onHero">{`${total.sub} in total`.trim()}</Text>
          {ratio === null ? null : (
            <View className="mt-4">
              <HeroBar ratio={ratio} />
              {/* The reorder level is always half way along. */}
              <View className="absolute h-bar w-px bg-hero" style={{ left: '50%' }} />
            </View>
          )}
          <Text className="mt-2 font-body text-caption text-onHero">
            {gap
              ? `${formatStock(gap.amount, line.item)} ${gap.short ? 'short of' : 'above'} the reorder level (${formatStock(Number(line.item.reorder_level), line.item)})`
              : 'No reorder level set.'}
          </Text>
        </Glass>
      ) : null}
    </>
  );

  return (
    <Page hero={hero} onRefresh={refresh}>
      <SyncBanner />

      {loading ? (
        <StateCard>
          <View className="gap-6 p-4">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} height={48} />
            ))}
          </View>
        </StateCard>
      ) : failed ? (
        <StateCard>
          <LoadFailed what="this item" onRetry={() => void refresh()} />
        </StateCard>
      ) : !line || !groups ? (
        <StateCard>
          <EmptyState
            compact
            icon="package"
            tint="surfaceAlt"
            title="Item not found."
            body="It may have been retired. Pull down to refresh."
          />
        </StateCard>
      ) : groups.warehouses.length + groups.houses.length === 0 ? (
        <StateCard>
          <EmptyState compact icon="archive" tint="surfaceAlt" title="None in stock anywhere." />
        </StateCard>
      ) : (
        <>
          {places('Warehouses', groups.warehouses, 'archive')}
          {places('Houses', groups.houses, 'home')}
        </>
      )}
    </Page>
  );
}
