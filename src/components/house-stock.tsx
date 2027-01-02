/** @jsxImportSource nativewind */
import { useContext, useEffect, useState } from 'react';
import { ActivityIndicator, BackHandler, Pressable, Text, View } from 'react-native';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import Feather from '@expo/vector-icons/Feather';
import { useQueryClient } from '@tanstack/react-query';
import { useNetworkState } from 'expo-network';
import * as Clipboard from 'expo-clipboard';
import * as Crypto from 'expo-crypto';
import * as Haptics from 'expo-haptics';

import { categoryIcon } from '@/components/stock-item-row';
import { SheetModal } from '@/components/price-sheet';
import { StockCountActionSheet, type ActionResult } from '@/components/stock-count-action-sheet';
import { Button } from '@/components/ui/button';
import { EmptyState, LoadFailed } from '@/components/ui/empty-state';
import { HeroTitle } from '@/components/ui/form-screen';
import { Glass } from '@/components/ui/glass';
import type { IconName } from '@/components/ui/icon';
import { Divider, HeroButton, ListCard, Page, RowIcon, SectionHead, StateCard } from '@/components/ui/page';
import { TabBarSpace } from '@/components/ui/screen';
import { Skeleton } from '@/components/ui/skeleton';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { ApiError, apiFetch, useGetAllPages, useGetData, type Paginated } from '@/lib/api';
import { formatRelative } from '@/lib/format';
import { codeTail, houseSupplies, unitActions, type HouseSupply } from '@/lib/house-stock';
import { goBack } from '@/lib/nav';
import { can } from '@/lib/permissions';
import { scanErrorMessage } from '@/lib/scan';
import { unitUseBody } from '@/lib/scan-actions';
import { useSession } from '@/lib/session';
import { consumeBlockReason, farmDateParam, type CountBatch, type CountUnit } from '@/lib/stock-count';
import { formatStock, type StockRow } from '@/lib/stock-summary';
import type { House, Item, StockUnit } from '@/lib/types';
import { ask } from '@/lib/ask';

const PREVIEW = 5;

/** Sealed units waiting in the house, opened ones being used, and equipment: tools are never opened or used up. */
export type UnitSection = 'sealed' | 'in-use' | 'equipment';

const SECTIONS = {
  sealed: {
    filter: 'status=BOUND&equipment=none',
    title: 'Sealed',
    pageTitle: 'Sealed stock',
    slug: 'allocated-stocks',
    icon: 'package' as IconName,
    since: 'in since',
    empty: { title: 'Nothing sealed here.', body: 'Units moved into this house wait here until someone opens one.' },
  },
  'in-use': {
    filter: 'status=IN_USE&equipment=none',
    title: 'In use',
    pageTitle: 'In use',
    slug: 'in-use-stocks',
    icon: 'play-circle' as IconName,
    since: 'here since',
    empty: { title: 'Nothing open right now.', body: 'Start using a sealed unit and it shows up here.' },
  },
  equipment: {
    filter: 'status=LIVE&equipment=only',
    title: 'Equipment',
    pageTitle: 'Equipment',
    slug: 'equipment',
    icon: 'tool' as IconName,
    since: 'here since',
    empty: { title: 'No equipment here.', body: 'Tools and machines moved into this house show up here.' },
  },
} as const;

/** Units of one kind physically in a house (their latest allocation is here). */
export function useHouseUnits(houseId: string, section: UnitSection, limit: number) {
  return useGetData<Paginated<StockUnit>>(
    `/stock-units?house_id=${houseId}&${SECTIONS[section].filter}&limit=${limit}`,
    ['stock-units', 'house', houseId, section, limit],
  );
}

/** All of them, every page: "Select all" has to mean all. */
function useAllHouseUnits(houseId: string, section: UnitSection) {
  return useGetAllPages<StockUnit>(`/stock-units?house_id=${houseId}&${SECTIONS[section].filter}`, [
    'stock-units',
    'house',
    houseId,
    section,
    'all',
  ]);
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

const toCountUnit = (u: StockUnit): CountUnit => {
  const item = u.purchase_item?.item;
  return {
    id: u.id,
    status: u.status,
    item: { id: item?.id ?? '', name: item?.name ?? 'Unit', category: item?.category ?? '', unit: item?.unit ?? '' },
  };
};

/**
 * Start or finish units straight from the list. A manager finishes through the count's sheet, one unit or many: it
 * asks the day and shows which batch pays, with the ones that have left the house to pick from. The server takes that
 * call from managers only, so a worker finishes one unit at a time, today, for the batch named in the question.
 */
function useUnitAction(houseId: string) {
  const queryClient = useQueryClient();
  const manager = can(useSession().employee?.role, 'report_discrepancy');
  const house = useGetData<House>(`/houses/${houseId}`, ['houses', houseId]).data ?? null;
  const today = farmDateParam(new Date());
  const batchQ = useGetData<{ batch: CountBatch }>(
    `/houses/${houseId}/batch-on?date=${today}`,
    ['house-batch-on', houseId, today],
    { enabled: !manager },
  );
  const [acting, setActing] = useState<{ units: StockUnit[]; only: 'CONSUMED' | 'START'; onDone?: () => void } | null>(null);
  const [opened, setOpened] = useState<StockUnit | null>(null);
  const [busy, setBusy] = useState<{ id: string; action: UseAction } | null>(null);

  // Both lists, the Used stock history, the house's activity and the Stock tab's levels all move.
  const refresh = () =>
    Promise.all(
      ['stock-units', 'house-stock', 'consumptions', 'items', 'houses'].map((key) =>
        queryClient.invalidateQueries({ queryKey: [key] }),
      ),
    );

  const send = async (unit: StockUnit, action: UseAction) => {
    setBusy({ id: unit.id, action });
    try {
      await apiFetch(`/stock-units/${unit.id}/use`, {
        method: 'POST',
        body: JSON.stringify(
          unitUseBody(action, { houseId, batchId: batchQ.data?.batch?.id, now: new Date(), key: Crypto.randomUUID() }),
        ),
      });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      await refresh();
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
    if (manager) return setActing({ units: [unit], only: 'CONSUMED' });
    const batch = batchQ.data?.batch ?? null;
    const stop = batchQ.data ? consumeBlockReason(batch) : "Couldn't load which batch is in this house. Try again in a moment.";
    if (stop) {
      if (!batchQ.data) void batchQ.refetch();
      return ask("Can't record it now", batchQ.data ? `${stop} Ask a manager to record it.` : stop);
    }
    // Finishing logs what was left as used and can't be taken back from the phone: ask first.
    const name = unit.purchase_item?.item.name ?? 'this unit';
    ask(`${name} ${codeTail(unit.id)} all used up?`, `What was left in it is recorded as used in this house. Cost goes to ${batch?.batch_code}.`, [
      { text: 'Go back', style: 'cancel' },
      { text: 'Yes, used up', style: 'destructive', onPress: () => void send(unit, 'finish') },
    ]);
  };

  const finished = (results: Map<string, ActionResult>) => {
    const failed = [...results.values()].flatMap((r) => (r.ok ? [] : [r.message]));
    if (failed.length === 0) acting?.onDone?.();
    setActing(null);
    void Haptics.notificationAsync(
      failed.length ? Haptics.NotificationFeedbackType.Error : Haptics.NotificationFeedbackType.Success,
    ).catch(() => {});
    void refresh();
    if (failed.length > 0)
      ask(
        results.size === 1 ? "It wasn't recorded" : `${failed.length} of ${results.size} weren't recorded`,
        [...new Set(failed)].join('\n'),
      );
  };

  const sheet =
    acting && house ? (
      <StockCountActionSheet
        units={acting.units.map(toCountUnit)}
        location={{ type: 'HOUSE', house }}
        only={acting.only}
        onClose={() => setActing(null)}
        onDone={finished}
      />
    ) : opened ? (
      <UnitSheet
        unit={opened}
        houseId={houseId}
        onClose={() => setOpened(null)}
        onAction={(what) => {
          setOpened(null);
          run(opened, what);
        }}
      />
    ) : null;

  return {
    open: setOpened,
    busy,
    manager,
    sheet,
    runMany: (units: StockUnit[], only: 'CONSUMED' | 'START', onDone: () => void) => setActing({ units, only, onDone }),
  };
}

/** What can be done with one unit, opened by tapping its row. */
function UnitSheet({
  unit,
  houseId,
  onAction,
  onClose,
}: {
  unit: StockUnit;
  houseId: string;
  onAction: (action: UseAction) => void;
  onClose: () => void;
}) {
  const offers = unitActions(unit, houseId);
  const item = unit.purchase_item?.item;
  return (
    <SheetModal visible onClose={onClose}>
      <View className="gap-6">
        <View className="flex-row items-center gap-4">
          <RowIcon icon={item ? categoryIcon(item.category) : 'package'} />
          <View className="flex-1">
            <Text className="font-heading text-title text-ink">{item?.name ?? 'Unit'}</Text>
            <Text className="font-body text-caption text-muted">{codeTail(unit.id)}</Text>
          </View>
        </View>
        <View className="gap-2">
          {offers.start ? <Button label="Start using" block onPress={() => onAction('start')} /> : null}
          {offers.finish ? (
            <Button
              label="Mark as consumed"
              variant={offers.start ? 'secondary' : 'primary'}
              tall
              block
              onPress={() => onAction('finish')}
            />
          ) : null}
        </View>
      </View>
    </SheetModal>
  );
}

/** One coded unit on one line: what it is, its code and how long it's been here. Tapping it opens what can be done
 *  with it, or ticks it while picking many. */
function UnitRow({
  unit,
  section,
  houseId,
  offline,
  action,
  selected,
  onToggle,
  onHold,
  last,
}: {
  unit: StockUnit;
  section: UnitSection;
  houseId: string;
  offline: boolean;
  action: ReturnType<typeof useUnitAction>;
  selected?: boolean;
  /** Given, rows are being picked: a tap ticks this one. */
  onToggle?: () => void;
  /** Holding a row starts picking, with this one ticked. */
  onHold?: () => void;
  last: boolean;
}) {
  const theme = useTheme();
  const cfg = SECTIONS[section];
  const [copied, setCopied] = useState(false);
  const item = unit.purchase_item?.item;
  const name = item?.name ?? 'Unit';
  const offers = unitActions(unit, houseId);
  const busy = action.busy?.id === unit.id;
  const arrived = unit.houseAllocations?.[0]?.occurred_at;
  // The server would mark a tool opened, but that means nothing for one.
  const opens = section !== 'equipment' && (offers.start || offers.finish);
  const press = onToggle ?? (opens && !offline && !action.busy ? () => action.open(unit) : undefined);

  const copy = async () => {
    // The whole id is the QR payload, so it pastes into the dashboard's search as-is.
    await Clipboard.setStringAsync(unit.id).catch(() => {});
    void Haptics.selectionAsync().catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <>
      <View className={`flex-row items-center ${selected && onToggle ? 'bg-primary/5' : ''}`}>
        <Pressable
          onPress={press}
          // Kept while picking too: without it, letting go after the hold counts as a tap and unticks the row.
          onLongPress={onHold}
          disabled={!press && !onHold}
          accessibilityRole={onToggle ? 'checkbox' : press ? 'button' : 'text'}
          accessibilityState={onToggle ? { checked: !!selected } : undefined}
          accessibilityLabel={`${name} ${codeTail(unit.id)}`}
          className="flex-1 flex-row items-center gap-4 py-4 pl-4 active:opacity-60"
        >
          <RowIcon icon={item ? categoryIcon(item.category) : cfg.icon} />
          <View className="flex-1">
            <Text className="font-body-medium text-body text-ink" numberOfLines={2}>
              {name}
            </Text>
            <Text className="font-body text-caption text-muted" numberOfLines={1}>
              {[codeTail(unit.id), arrived ? `${cfg.since} ${formatRelative(arrived)}` : null].filter(Boolean).join(', ')}
            </Text>
          </View>
          {onToggle ? (
            <View
              className={`mr-4 h-6 w-6 items-center justify-center rounded-full border-2 ${selected ? 'border-primary bg-primary' : 'border-line'}`}
            >
              {selected ? <Feather name="check" size={14} color={theme.onPrimary} /> : null}
            </View>
          ) : null}
        </Pressable>
        {onToggle ? null : (
          <Pressable
            onPress={() => void copy()}
            accessibilityRole="button"
            accessibilityLabel={copied ? 'Copied' : `Copy the code of ${name}`}
            className="h-12 w-12 items-center justify-center active:opacity-60"
          >
            <Feather name={copied ? 'check' : 'copy'} size={18} color={copied ? theme.success : theme.muted} />
          </Pressable>
        )}
        {opens && !onToggle ? (
          // Only a sign that the row opens: the row itself is the button.
          <View className="pr-4" pointerEvents="none">
            {busy ? (
              <ActivityIndicator size="small" color={theme.primary} />
            ) : (
              <Feather name="chevron-right" size={20} color={theme.muted} />
            )}
          </View>
        ) : null}
      </View>
      {last ? null : <Divider />}
    </>
  );
}

/** A supply without codes: how much this house holds. Tapping it logs what the house used. */
function SupplyRow({ supply, houseId, last }: { supply: HouseSupply; houseId: string; last: boolean }) {
  const theme = useTheme();
  const held = formatStock(supply.balance, supply.item);
  return (
    <>
      <Pressable
        onPress={() => router.push(`/use-supplies?house_id=${houseId}&item_id=${supply.item.id}` as Href)}
        accessibilityRole="button"
        accessibilityLabel={`Log ${supply.item.name} consumed, ${held} in this house`}
        className="flex-row items-center gap-4 p-4 active:opacity-60"
      >
        <RowIcon icon={categoryIcon(supply.item.category)} />
        <View className="flex-1">
          <Text className="font-body-medium text-body text-ink" numberOfLines={2}>
            {supply.item.name}
          </Text>
          <Text className="font-body text-caption text-muted" numberOfLines={1}>
            {held} in this house
          </Text>
        </View>
        <Feather name="chevron-right" size={20} color={theme.muted} />
      </Pressable>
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
        // Sealed and In use always link through: their pages also select many at once.
        action={total > units.length || section !== 'equipment' ? 'See all' : undefined}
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
      {offline && section !== 'equipment' ? <OfflineNote /> : null}
      {action.sheet}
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

/** houses/:id/allocated-stocks, in-use-stocks and equipment: every unit of that kind in the house. Managers press
 *  Select to tick many (or all) and start or finish them in one go. */
export function HouseUnitsScreen({ section }: { section: UnitSection }) {
  const cfg = SECTIONS[section];
  const { id } = useLocalSearchParams<{ id: string }>();
  const houseQ = useGetData<House>(`/houses/${id}`, ['houses', id]);
  const q = useAllHouseUnits(id, section);
  const action = useUnitAction(id);
  const offline = useNetworkState().isConnected === false;
  const units = q.data?.results ?? [];
  const tabSpace = useContext(TabBarSpace);
  const [barHeight, setBarHeight] = useState(0);

  const selectable = action.manager && !offline && section !== 'equipment';
  const [picking, setPicking] = useState(false);
  const selecting = picking && selectable && units.length > 0;
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  // What is ticked and still on the list: a unit that was finished drops off by itself.
  const selected = selecting ? units.filter((u) => ticked.has(u.id)) : [];
  const all = units.length > 0 && selected.length === units.length;
  const toggle = (unitId: string) => {
    const next = new Set(ticked);
    if (!next.delete(unitId)) next.add(unitId);
    setTicked(next);
  };

  const pick = (ids: string[]) => {
    setTicked(new Set(ids));
    setPicking(true);
  };
  const stop = () => setPicking(false);

  // The phone's back button leaves picking first, then the page.
  useEffect(() => {
    if (!selecting) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setPicking(false);
      return true;
    });
    return () => sub.remove();
  }, [selecting]);

  const refresh = () => Promise.allSettled([houseQ.refetch(), q.refetch()]);

  const page = (
    <Page
      hero={
        <HeroTitle
          title={cfg.pageTitle}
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
          <SectionHead
            title={selecting ? `${selected.length} selected` : cfg.title}
            note={selecting ? undefined : String(units.length)}
            action={selecting ? (all ? 'Select none' : 'Select all') : selectable ? 'Select' : undefined}
            onAction={() => pick(selecting && !all ? units.map((u) => u.id) : [])}
            onCancel={selecting ? stop : undefined}
          />
          <ListCard>
            {units.map((unit, i) => (
              <UnitRow
                key={unit.id}
                unit={unit}
                section={section}
                houseId={id}
                offline={offline}
                action={action}
                selected={ticked.has(unit.id)}
                onToggle={selecting ? () => toggle(unit.id) : undefined}
                onHold={selectable ? () => (selecting ? toggle(unit.id) : pick([unit.id])) : undefined}
                last={i === units.length - 1}
              />
            ))}
          </ListCard>
          {offline && section !== 'equipment' ? <OfflineNote /> : null}
        </>
      )}
    </Page>
  );

  return (
    <View className="flex-1">
      <TabBarSpace.Provider value={tabSpace + (selected.length > 0 ? barHeight + Spacing.sm : 0)}>{page}</TabBarSpace.Provider>
      {selected.length > 0 ? (
        // Just above the tab bar. Both buttons open a sheet, so a wrong tap writes nothing.
        <View
          className="absolute inset-x-4"
          style={{ bottom: tabSpace - Spacing.sm }}
          onLayout={(e) => setBarHeight(e.nativeEvent.layout.height)}
        >
          <Glass tone="panel" radius={Radius.sheet} style={{ padding: Spacing.sm }}>
            <View className="flex-row gap-2">
              {section === 'sealed' ? (
                <View className="flex-1">
                  <Button label={`Start ${selected.length}`} variant="secondary" tall block onPress={() => action.runMany(selected, 'START', stop)} />
                </View>
              ) : null}
              <View className="flex-1">
                <Button label={`Consumed ${selected.length}`} block onPress={() => action.runMany(selected, 'CONSUMED', stop)} />
              </View>
            </View>
          </Glass>
        </View>
      ) : null}
      {action.sheet}
    </View>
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
