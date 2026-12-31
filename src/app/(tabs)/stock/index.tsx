/** @jsxImportSource nativewind */
import { Fragment, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Keyboard, Pressable, TextInput, View } from 'react-native';
import Feather from '@expo/vector-icons/Feather';

import { Shortcuts, type Feature } from '@/components/feature-grid';
import { StockItemRow, categoryIcon } from '@/components/stock-item-row';
import { Chips } from '@/components/ui/chips';
import { EmptyState, LoadFailed } from '@/components/ui/empty-state';
import { HeroTitle } from '@/components/ui/form-screen';
import { Glass } from '@/components/ui/glass';
import { HeroFigure, HeroRule, ListCard, Page, SectionHead, StateCard } from '@/components/ui/page';
import { SegmentedToggle } from '@/components/ui/segmented-toggle';
import { Skeleton } from '@/components/ui/skeleton';
import { SyncBanner } from '@/components/ui/sync-banner';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useGetAllPages, useGetData } from '@/lib/api';
import { goBack } from '@/lib/nav';
import { can } from '@/lib/permissions';
import { humanise } from '@/lib/profile-format';
import { useSession } from '@/lib/session';
import {
  attentionOrder,
  categoryCounts,
  filterStock,
  searchStock,
  statusCounts,
  stockState,
  summarizeStock,
  type StockState,
  type StockFilter,
  type StockRow,
} from '@/lib/stock-summary';
import type { Item, ScanSale } from '@/lib/types';
import { waitingCount } from '@/lib/sale-scan';

const WORKER_SHORTCUTS: Feature[] = [
  { label: 'Move to house', href: '/scan/allocate', icon: 'arrow-forward' },
  { label: 'Use an item', href: '/scan/consume', icon: 'cube' },
  { label: 'Use supplies', href: '/use-supplies', icon: 'basket' },
  { label: 'Look up a code', href: '/scan/lookup', icon: 'search' },
];

/** The list's groups, in attention order (`attentionOrder` sorts the same way). */
const SECTIONS: { state: StockState; label: string }[] = [
  { state: 'LOW', label: 'Running low' },
  { state: 'OK', label: 'In stock' },
  { state: 'OUT', label: 'Out of stock' },
];

const EMPTY_BY_STATUS = {
  LOW: 'Nothing is below its reorder level.',
  OUT: 'Nothing is out of stock.',
} as const;

/** docs/navigation-redesign-design.md — what stock there is, what is running low, and the scan actions. */
export default function StockScreen() {
  const theme = useTheme();
  const { employee } = useSession();
  const isManager = can(employee?.role, 'assign_task');
  const [status, setStatus] = useState<StockFilter['status']>('ALL');
  const [category, setCategory] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [typing, setTyping] = useState(false);
  const input = useRef<ComponentRef<typeof TextInput>>(null);

  // Android's Back closes the keyboard but leaves the field focused: let go of it, so the page comes back.
  useEffect(() => {
    const sub = Keyboard.addListener('keyboardDidHide', () => input.current?.blur());
    return () => sub.remove();
  }, []);

  const items = useGetAllPages<Item>('/items?is_active=true', ['items', 'active']);
  const rows = useGetData<StockRow[]>('/items/stock-by-location', ['items', 'stock-by-location']);

  const lines = useMemo(
    () => summarizeStock(items.data?.results ?? [], rows.data ?? []),
    [items.data, rows.data],
  );
  const counts = statusCounts(lines);
  const categories = categoryCounts(lines);
  const shown = attentionOrder(searchStock(filterStock(lines, { status, category }), query));
  const sections = SECTIONS.map((sec) => ({ ...sec, lines: shown.filter((l) => stockState(l) === sec.state) })).filter(
    (sec) => sec.lines.length > 0,
  );
  const searching = query.trim().length > 0;
  // The figures and shortcuts step aside for a search: with them in place the keyboard covered every result.
  const focused = typing || searching;

  // QR sales waiting for their packs to be scanned out (managers only; the endpoint is manager-level).
  const saleScans = useGetData<ScanSale[]>('/sale-scans', ['sale-scans'], { enabled: isManager });
  const shortcuts: Feature[] = isManager
    ? [
        ...WORKER_SHORTCUTS,
        { label: 'Link items', href: '/link', icon: 'qr-code' },
        { label: 'Sales', href: '/sales', icon: 'bag-handle', count: waitingCount(saleScans.data ?? []) },
      ]
    : WORKER_SHORTCUTS;

  // `isPending`, not `isLoading`: offline with nothing cached a query is paused and never "loading".
  const isLoading = (items.isPending && !items.data) || (rows.isPending && !rows.data);
  const offlineNoData =
    (items.isPending && items.fetchStatus === 'paused') || (rows.isPending && rows.fetchStatus === 'paused');

  const refresh = () => Promise.allSettled([items.refetch(), rows.refetch()]);
  const isError = (items.isError && !items.data) || (rows.isError && !rows.data);
  const clearFilters = () => {
    setStatus('ALL');
    setCategory(null);
    setQuery('');
  };

  const figure = (n: number) => (items.data && rows.data ? String(n) : '–');
  const hero = (
    <>
      <HeroTitle title="Stock" leading="back" onLeave={goBack} />
      {focused ? null : (
        <Glass tone="hero" style={{ marginTop: Spacing.xxl }}>
          <View className="flex-row">
            <HeroFigure value={figure(counts.LOW)} label="Running low" />
            <HeroRule />
            <HeroFigure value={figure(counts.OUT)} label="Out of stock" />
            <HeroRule />
            <HeroFigure value={figure(counts.ALL)} label="All items" />
          </View>
        </Glass>
      )}
    </>
  );

  return (
    <Page hero={hero} onRefresh={refresh}>
      <SyncBanner />

      {focused ? null : (
        <View className="mt-4">
          <Shortcuts items={shortcuts} />
        </View>
      )}

      <View className="mt-6 gap-4">
        <View className="min-h-tap flex-row items-center gap-2 rounded-control bg-surface px-4">
          <Feather name="search" size={24} color={theme.muted} />
          <TextInput
            ref={input}
            onFocus={() => setTyping(true)}
            onBlur={() => setTyping(false)}
            value={query}
            onChangeText={setQuery}
            placeholder="Search items"
            placeholderTextColor={theme.muted}
            accessibilityLabel="Search items"
            returnKeyType="search"
            autoCorrect={false}
            className="min-h-tap flex-1 font-body text-body text-ink"
          />
          {focused ? (
            <Pressable
              onPress={() => {
                setQuery('');
                input.current?.blur();
              }}
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              hitSlop={12}
            >
              <Feather name="x" size={24} color={theme.muted} />
            </Pressable>
          ) : null}
        </View>

        <SegmentedToggle
          value={status}
          onChange={setStatus}
          options={[
            { value: 'ALL', label: 'All' },
            { value: 'LOW', label: 'Low' },
            { value: 'OUT', label: 'Out' },
          ]}
        />

        {categories.length > 1 ? (
          <Chips
            options={categories.map((c) => ({
              value: c.category,
              label: humanise(c.category),
              count: c.count,
              icon: categoryIcon(c.category),
            }))}
            value={category}
            // Tapping the chosen one again shows every category.
            onChange={(c) => setCategory(c === category ? null : c)}
          />
        ) : null}
      </View>

      {offlineNoData ? (
        <StateCard>
          <EmptyState
            compact
            icon="wifi-off"
            tint="surfaceAlt"
            title="You're offline."
            body="Stock shows up once you're connected."
          />
        </StateCard>
      ) : isLoading ? (
        <StateCard>
          <View className="gap-6 p-4">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} height={48} />
            ))}
          </View>
        </StateCard>
      ) : isError ? (
        <StateCard>
          <LoadFailed what="stock" onRetry={() => void refresh()} />
        </StateCard>
      ) : lines.length === 0 ? (
        <StateCard>
          <EmptyState
            compact
            icon="archive"
            tint="surfaceAlt"
            title="No items yet."
            body="Items are set up in the admin dashboard."
          />
        </StateCard>
      ) : shown.length === 0 ? (
        <StateCard>
          <EmptyState
            compact
            icon={searching ? 'search' : 'check-circle'}
            tint={searching ? 'surfaceAlt' : 'tintGreen'}
            title={
              searching ? 'No items match.' : status === 'ALL' ? 'Nothing in this category.' : EMPTY_BY_STATUS[status]
            }
            action={{ label: 'Clear filters', onPress: clearFilters }}
          />
        </StateCard>
      ) : (
        sections.map((sec) => (
          <Fragment key={sec.state}>
            <SectionHead title={sec.label} note={String(sec.lines.length)} />
            <ListCard>
              {sec.lines.map((line, i) => (
                <StockItemRow key={line.item.id} line={line} last={i === sec.lines.length - 1} />
              ))}
            </ListCard>
          </Fragment>
        ))
      )}
    </Page>
  );
}
