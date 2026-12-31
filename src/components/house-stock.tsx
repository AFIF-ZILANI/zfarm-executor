/** @jsxImportSource nativewind */
import { useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import Feather from '@expo/vector-icons/Feather';
import { useQueryClient } from '@tanstack/react-query';
import { useNetworkState } from 'expo-network';
import * as Clipboard from 'expo-clipboard';
import * as Crypto from 'expo-crypto';
import * as Haptics from 'expo-haptics';

import { categoryIcon } from '@/components/stock-item-row';
import { useResolvedBatch } from '@/components/ui/batch-resolver';
import { EmptyState, LoadFailed } from '@/components/ui/empty-state';
import { HeroTitle } from '@/components/ui/form-screen';
import type { IconName } from '@/components/ui/icon';
import { Divider, HeroButton, ListCard, Page, RowIcon, SectionHead, StateCard } from '@/components/ui/page';
import { Skeleton } from '@/components/ui/skeleton';
import { useTheme } from '@/hooks/use-theme';
import { ApiError, apiFetch, useGetAllPages, useGetData, type Paginated } from '@/lib/api';
import { formatRelative } from '@/lib/format';
import { codeTail, houseSupplies, unitActions, type HouseSupply } from '@/lib/house-stock';
import { goBack } from '@/lib/nav';
import { scanErrorMessage } from '@/lib/scan';
import { unitUseBody } from '@/lib/scan-actions';
import { formatStock, type StockRow } from '@/lib/stock-summary';
import type { House, Item, StockUnit } from '@/lib/types';
import { ask } from '@/lib/ask';

const PREVIEW = 5;

/** Sealed units waiting in the house, and opened ones being used. */
export type UnitSection = 'sealed' | 'in-use';

const SECTIONS = {
  sealed: {
    status: 'BOUND',
    title: 'Sealed',
    slug: 'allocated-stocks',
    icon: 'package' as IconName,
    since: 'in since',
    empty: { title: 'Nothing sealed here.', body: 'Units moved into this house wait here until someone opens one.' },
  },
  'in-use': {
    status: 'IN_USE',
    title: 'In use',
    slug: 'in-use-stocks',
    icon: 'play-circle' as IconName,
    since: 'here since',
    empty: { title: 'Nothing open right now.', body: 'Start using a sealed unit and it shows up here.' },
  },
} as const;

/** Units of one kind physically in a house (their latest allocation is here). */
export function useHouseUnits(houseId: string, section: UnitSection, limit: number) {
  return useGetData<Paginated<StockUnit>>(
    `/stock-units?house_id=${houseId}&status=${SECTIONS[section].status}&limit=${limit}`,
    ['stock-units', 'house', houseId, section, limit],
  );
}

/** Feed and other uncoded supplies held in this house. Same URLs and keys as the Stock tab. */
export function useHouseSupplies(houseId: string) {
  const items = useGetAllPages<Item>('/items?is_active=true', ['items', 'active']);
  const rows = useGetData<StockRow[]>('/items/stock-by-location', ['items', 'stock-by-location']);
  const supplies = items.data && rows.data ? houseSupplies(items.data.results, rows.data, houseId) : undefined;
  return {
    supplies,
    isPending: items.isPending || rows.isPending,
    isError: (items.isError && !items.data) || (rows.isError && !rows.data),
    refetch: () => Promise.allSettled([items.refetch(), rows.refetch()]),
  };
}

type UseAction = 'start' | 'finish';

/** Start or finish one unit straight from the list. One unit at a time, like the scanner. */
function useUnitAction(houseId: string) {
  const queryClient = useQueryClient();
  const { balance } = useResolvedBatch(houseId);
  const [busy, setBusy] = useState<{ id: string; action: UseAction } | null>(null);

  const send = async (unit: StockUnit, action: UseAction) => {
    setBusy({ id: unit.id, action });
    try {
      await apiFetch(`/stock-units/${unit.id}/use`, {
        method: 'POST',
        body: JSON.stringify(
          unitUseBody(action, { houseId, batchId: balance?.batch_id, now: new Date(), key: Crypto.randomUUID() }),
        ),
      });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      // Both lists, the Used stock history and the Stock tab's levels all move.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['stock-units'] }),
        queryClient.invalidateQueries({ queryKey: ['house-stock'] }),
        queryClient.invalidateQueries({ queryKey: ['consumptions'] }),
        queryClient.invalidateQueries({ queryKey: ['items'] }),
      ]);
    } catch (err) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      const message = err instanceof ApiError ? scanErrorMessage(err.status, err.message) : 'Something went wrong.';
      ask(action === 'start' ? "Couldn't start it" : "Couldn't record it", message);
    } finally {
      setBusy(null);
    }
  };

  const run = (unit: StockUnit, action: UseAction) => {
    if (busy) return;
    if (action === 'start') return void send(unit, 'start');
    // Finishing logs what was left as used and can't be taken back from the phone: ask first.
    const name = unit.purchase_item?.item.name ?? 'this unit';
    ask(`${name} ${codeTail(unit.id)} all used up?`, 'What was left in it is recorded as used in this house.', [
      { text: 'Go back', style: 'cancel' },
      { text: 'Yes, used up', style: 'destructive', onPress: () => void send(unit, 'finish') },
    ]);
  };

  return { run, busy };
}

type Segment = {
  key: string;
  label: string;
  icon: IconName;
  onPress: () => void;
  /** The main thing to do with this unit: tinted, the rest stay neutral. */
  main?: boolean;
  disabled?: boolean;
  loading?: boolean;
  done?: boolean;
};

/** Equal buttons on one line under a row. Labels shrink a little rather than wrap at large font sizes. */
function ActionBar({ segments }: { segments: Segment[] }) {
  const theme = useTheme();
  return (
    <View className="flex-row gap-2">
      {segments.map((s) => {
        const off = !!(s.disabled || s.loading);
        const color = s.done ? theme.success : s.main ? theme.primary : theme.ink;
        return (
          <Pressable
            key={s.key}
            onPress={s.onPress}
            disabled={off}
            hitSlop={{ top: 4, bottom: 4 }}
            accessibilityRole="button"
            accessibilityLabel={s.label}
            accessibilityState={{ disabled: off }}
            className={`flex-1 flex-row items-center justify-center gap-2 rounded-control px-2 active:opacity-60 ${
              s.main ? 'bg-primary/10' : 'border border-line'
            } ${s.disabled ? 'opacity-40' : ''}`}
            style={{ height: 40 }}
          >
            {s.loading ? (
              <ActivityIndicator size="small" color={theme.primary} />
            ) : (
              <Feather name={s.done ? 'check' : s.icon} size={16} color={color} />
            )}
            <Text
              className="shrink font-body-medium text-caption"
              style={{ color }}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
            >
              {s.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** One coded unit: what it is, its code, how long it's been here, and what can be done with it. */
function UnitRow({
  unit,
  section,
  houseId,
  offline,
  action,
  last,
}: {
  unit: StockUnit;
  section: UnitSection;
  houseId: string;
  offline: boolean;
  action: ReturnType<typeof useUnitAction>;
  last: boolean;
}) {
  const cfg = SECTIONS[section];
  const [copied, setCopied] = useState(false);
  const item = unit.purchase_item?.item;
  const can = unitActions(unit, houseId);
  const busy = action.busy?.id === unit.id ? action.busy.action : null;
  const blocked = offline || (action.busy !== null && !busy);
  const arrived = unit.houseAllocations?.[0]?.occurred_at;

  const copy = async () => {
    // The whole id is the QR payload, so it pastes into the dashboard's search as-is.
    await Clipboard.setStringAsync(unit.id).catch(() => {});
    void Haptics.selectionAsync().catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const segments: Segment[] = [];
  if (can.start)
    segments.push({
      key: 'start',
      label: 'Start',
      icon: 'play',
      main: true,
      onPress: () => action.run(unit, 'start'),
      disabled: blocked || busy === 'finish',
      loading: busy === 'start',
    });
  if (can.finish)
    segments.push({
      key: 'finish',
      label: 'Consumed',
      icon: 'check-circle',
      main: !can.start,
      onPress: () => action.run(unit, 'finish'),
      disabled: blocked || busy === 'start',
      loading: busy === 'finish',
    });
  segments.push({ key: 'copy', label: copied ? 'Copied' : 'Copy', icon: 'copy', onPress: () => void copy(), done: copied });

  return (
    <>
      <View className="gap-4 p-4">
        <View className="flex-row items-center gap-4">
          <RowIcon icon={item ? categoryIcon(item.category) : cfg.icon} />
          <View className="flex-1">
            <Text className="font-body-medium text-body text-ink" numberOfLines={2}>
              {item?.name ?? 'Unit'}
            </Text>
            <Text className="font-body text-caption text-muted" numberOfLines={1}>
              {[codeTail(unit.id), arrived ? `${cfg.since} ${formatRelative(arrived)}` : null].filter(Boolean).join(' · ')}
            </Text>
          </View>
        </View>
        <ActionBar segments={segments} />
      </View>
      {last ? null : <Divider />}
    </>
  );
}

/** A supply without codes: how much this house holds, and a way to log what it used. */
function SupplyRow({ supply, houseId, last }: { supply: HouseSupply; houseId: string; last: boolean }) {
  const theme = useTheme();
  return (
    <>
      <View className="flex-row items-center gap-4 p-4">
        <RowIcon icon={categoryIcon(supply.item.category)} />
        <View className="flex-1">
          <Text className="font-body-medium text-body text-ink" numberOfLines={2}>
            {supply.item.name}
          </Text>
          <Text className="font-body text-caption text-muted" numberOfLines={1}>
            {formatStock(supply.balance, supply.item)} in this house
          </Text>
        </View>
        <Pressable
          onPress={() => router.push(`/use-supplies?house_id=${houseId}&item_id=${supply.item.id}` as Href)}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={`Log ${supply.item.name} consumed`}
          className="flex-row items-center gap-2 rounded-control bg-primary/10 px-4 active:opacity-60"
          style={{ height: 40 }}
        >
          <Feather name="edit-3" size={16} color={theme.primary} />
          <Text className="font-body-medium text-caption text-primary" numberOfLines={1}>
            Consumed
          </Text>
        </Pressable>
      </View>
      {last ? null : <Divider />}
    </>
  );
}

function OfflineNote() {
  const theme = useTheme();
  return (
    <View className="mt-2 flex-row items-center gap-2 px-4">
      <Feather name="wifi-off" size={16} color={theme.muted} />
      <Text className="flex-1 font-body text-caption text-muted">Starting and finishing needs a connection.</Text>
    </View>
  );
}

function LoadingRows() {
  return (
    <StateCard>
      <View className="gap-6 p-4">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} height={48} />
        ))}
      </View>
    </StateCard>
  );
}

/** The house screen's card for one unit kind: the first few with actions, and the full page behind
 *  "See all". Renders nothing while empty, like the other stock cards. */
export function HouseUnitsCard({ houseId, section }: { houseId: string; section: UnitSection }) {
  const cfg = SECTIONS[section];
  const q = useHouseUnits(houseId, section, PREVIEW);
  const action = useUnitAction(houseId);
  const offline = useNetworkState().isConnected === false;
  const units = q.data?.results ?? [];
  if (units.length === 0) return null;
  const total = q.data?.total ?? units.length;

  return (
    <>
      <SectionHead
        title={cfg.title}
        note={String(total)}
        // Sealed always links through: its page also holds the move-in history.
        action={total > units.length || section === 'sealed' ? 'See all' : undefined}
        onAction={() => router.push(`/houses/${houseId}/${cfg.slug}` as Href)}
      />
      <ListCard>
        {units.map((unit, i) => (
          <UnitRow
            key={unit.id}
            unit={unit}
            section={section}
            houseId={houseId}
            offline={offline}
            action={action}
            last={i === units.length - 1}
          />
        ))}
      </ListCard>
      {offline ? <OfflineNote /> : null}
    </>
  );
}

/** The house screen's card of feed and supplies held in this house. */
export function HouseSuppliesCard({ houseId }: { houseId: string }) {
  const { supplies } = useHouseSupplies(houseId);
  if (!supplies || supplies.length === 0) return null;
  const shown = supplies.slice(0, PREVIEW);

  return (
    <>
      <SectionHead
        title="Feed & supplies"
        note={String(supplies.length)}
        action={supplies.length > shown.length ? 'See all' : undefined}
        onAction={() => router.push(`/houses/${houseId}/bulk-stocks` as Href)}
      />
      <ListCard>
        {shown.map((supply, i) => (
          <SupplyRow key={supply.item.id} supply={supply} houseId={houseId} last={i === shown.length - 1} />
        ))}
      </ListCard>
    </>
  );
}

const MAX = 100; // the server caps a page at 100

/** houses/:id/allocated-stocks and houses/:id/in-use-stocks: every unit of that kind in the house. */
export function HouseUnitsScreen({ section }: { section: UnitSection }) {
  const cfg = SECTIONS[section];
  const { id } = useLocalSearchParams<{ id: string }>();
  const houseQ = useGetData<House>(`/houses/${id}`, ['houses', id]);
  const q = useHouseUnits(id, section, MAX);
  const action = useUnitAction(id);
  const offline = useNetworkState().isConnected === false;
  const units = q.data?.results ?? [];
  const total = q.data?.total ?? 0;

  const refresh = () => Promise.allSettled([houseQ.refetch(), q.refetch()]);

  return (
    <Page
      hero={
        <HeroTitle
          title={section === 'sealed' ? 'Sealed stock' : 'In use'}
          subtitle={houseQ.data?.name}
          leading="back"
          onLeave={goBack}
          // The move-in history used to be this page; it stays one tap away.
          action={
            section === 'sealed' ? (
              <HeroButton
                icon="clock"
                label="Move-in history"
                onPress={() => router.push(`/houses/${id}/allocation-history` as Href)}
              />
            ) : undefined
          }
        />
      }
      onRefresh={refresh}
    >
      {q.isPending ? (
        <LoadingRows />
      ) : q.isError && !q.data ? (
        <StateCard>
          <LoadFailed what="this stock" onRetry={() => void q.refetch()} />
        </StateCard>
      ) : units.length === 0 ? (
        <StateCard>
          <EmptyState compact icon={cfg.icon} tint="surfaceAlt" title={cfg.empty.title} body={cfg.empty.body} />
        </StateCard>
      ) : (
        <>
          <SectionHead title={cfg.title} note={String(total)} />
          <ListCard>
            {units.map((unit, i) => (
              <UnitRow
                key={unit.id}
                unit={unit}
                section={section}
                houseId={id}
                offline={offline}
                action={action}
                last={i === units.length - 1}
              />
            ))}
          </ListCard>
          {offline ? <OfflineNote /> : null}
          {total > units.length ? (
            <Text className="mt-4 text-center font-body text-caption text-muted">
              Showing the first {units.length} of {total}.
            </Text>
          ) : null}
        </>
      )}
    </Page>
  );
}

/** houses/:id/bulk-stocks: every uncoded supply this house holds. */
export function BulkStockScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const houseQ = useGetData<House>(`/houses/${id}`, ['houses', id]);
  const q = useHouseSupplies(id);
  const supplies = q.supplies ?? [];

  const refresh = () => Promise.allSettled([houseQ.refetch(), q.refetch()]);

  return (
    <Page
      hero={<HeroTitle title="Feed & supplies" subtitle={houseQ.data?.name} leading="back" onLeave={goBack} />}
      onRefresh={refresh}
    >
      {q.isError ? (
        <StateCard>
          <LoadFailed what="this stock" onRetry={() => void q.refetch()} />
        </StateCard>
      ) : q.isPending ? (
        <LoadingRows />
      ) : supplies.length === 0 ? (
        <StateCard>
          <EmptyState
            compact
            icon="package"
            tint="surfaceAlt"
            title="No feed or supplies in this house."
            body="Feed and other uncoded supplies show up here once they're moved into the house."
          />
        </StateCard>
      ) : (
        <>
          <SectionHead title="In this house" note={String(supplies.length)} />
          <ListCard>
            {supplies.map((supply, i) => (
              <SupplyRow key={supply.item.id} supply={supply} houseId={id} last={i === supplies.length - 1} />
            ))}
          </ListCard>
        </>
      )}
    </Page>
  );
}
