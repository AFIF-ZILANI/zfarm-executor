/** @jsxImportSource nativewind */
import { Fragment } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router, type Href } from 'expo-router';

import { SoldPacksRow, saleDate } from '@/components/sale-parts';
import { EmptyState, LoadFailed } from '@/components/ui/empty-state';
import { HeroTitle } from '@/components/ui/form-screen';
import { Glass } from '@/components/ui/glass';
import { Divider, HeroFigure, HeroRule, ListCard, Page, SectionHead, StateCard } from '@/components/ui/page';
import { Skeleton } from '@/components/ui/skeleton';
import { WithSubmitBar } from '@/components/ui/submit-bar';
import { Spacing } from '@/constants/theme';
import { useGetData } from '@/lib/api';
import { useBasket } from '@/lib/basket-store';
import { formatMoney, parseMoney } from '@/lib/format';
import { goBack } from '@/lib/nav';
import { waitingCount } from '@/lib/sale-scan';
import { salesTotals } from '@/lib/sales-summary';
import type { CounterSaleRow, ScanSale } from '@/lib/types';
import { ask } from '@/lib/ask';

/**
 * Everything about regular sales in one place: start (or carry on with) a sale, the QR sales waiting to be
 * scanned out, and this manager's recent sales. docs/superpowers/specs/2026-12-03-mobile-counter-sale-design.md.
 */
export default function SalesScreen() {
  const { basket, discard } = useBasket();
  const scans = useGetData<ScanSale[]>('/sale-scans', ['sale-scans']);
  const recent = useGetData<CounterSaleRow[]>('/counter/sales', ['counter-sales']);

  const waiting = waitingCount(scans.data ?? []);
  const inBasket = basket.lines.length;
  const sales = recent.data ?? [];
  const totals = recent.data ? salesTotals(recent.data) : null;

  const confirmDiscard = () =>
    ask('Discard this sale?', 'Everything you scanned and priced is thrown away. Nothing has been saved.', [
      { text: 'Keep it', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: discard },
    ]);

  const hero = (
    <>
      <HeroTitle title="Sales" leading="back" onLeave={goBack} />
      <Glass tone="hero" style={{ marginTop: Spacing.xxl }}>
        <View className="p-4">
          <Text className="font-body-semibold text-hero text-onHero" numberOfLines={1} adjustsFontSizeToFit>
            {totals ? formatMoney(totals.sold) : '–'}
          </Text>
          <Text className="font-body text-caption text-onHero">My sales, last 30 days</Text>
        </View>
        <View className="mx-4 h-px bg-onHero/30" />
        <View className="flex-row">
          <HeroFigure value={totals ? formatMoney(totals.due) : '–'} label="Still due" />
          <HeroRule />
          <HeroFigure value={totals ? String(totals.toPrice) : '–'} label="Need a price" />
        </View>
      </Glass>
    </>
  );

  return (
    <WithSubmitBar
      bar={{
        label: inBasket > 0 ? `Continue sale · ${inBasket} ${inBasket === 1 ? 'item' : 'items'}` : 'New sale',
        icon: 'shopping-bag',
        onPress: () => router.push('/sales/new' as Href),
        ...(inBasket > 0 && { secondary: { label: 'Discard this sale', onPress: confirmDiscard } }),
      }}
    >
      <Page hero={hero} onRefresh={() => Promise.allSettled([recent.refetch(), scans.refetch()])}>
        <View className="mt-6">
          <ListCard>
            <SoldPacksRow
              count={waiting}
              note={waiting > 0 ? `QR ${waiting === 1 ? 'sale' : 'sales'} waiting for a scan` : 'No QR sales waiting'}
            />
          </ListCard>
        </View>

        {recent.isLoading ? (
          <StateCard>
            <View className="gap-6 p-4">
              <Skeleton height={48} />
              <Skeleton height={48} />
            </View>
          </StateCard>
        ) : recent.isError && !recent.data ? (
          <StateCard>
            <LoadFailed what="your sales" onRetry={() => void recent.refetch()} />
          </StateCard>
        ) : sales.length === 0 ? (
          <StateCard>
            <EmptyState
              compact
              icon="shopping-bag"
              tint="surfaceAlt"
              title="No sales yet."
              body="Sales you save on this phone show up here."
            />
          </StateCard>
        ) : (
          <>
            <SectionHead title="My recent sales" note={String(sales.length)} />
            <ListCard>
              {sales.map((s, i) => (
                <Fragment key={s.id}>
                  {i > 0 ? <Divider /> : null}
                  <SaleRow sale={s} />
                </Fragment>
              ))}
            </ListCard>
          </>
        )}
      </Page>
    </WithSubmitBar>
  );
}

/** Where a sale stands, in words. Amber is the only colour: something is still to do. */
function standing(s: CounterSaleRow): { label: string; open: boolean } {
  if (s.status === 'CANCELLED') return { label: 'Cancelled', open: false };
  if (s.price_pending) return { label: 'Set price', open: true };
  if (parseMoney(s.due) > 0) return { label: `Due ${formatMoney(s.due)}`, open: true };
  return { label: 'Paid', open: false };
}

function SaleRow({ sale }: { sale: CounterSaleRow }) {
  const name = sale.customer_name ?? 'Walk-in';
  const cancelled = sale.status === 'CANCELLED';
  const { label, open } = standing(sale);
  const amount = sale.price_pending ? '–' : formatMoney(sale.total);
  return (
    <Pressable
      onPress={() => router.push(`/sales/${sale.id}` as Href)}
      accessibilityRole="button"
      accessibilityLabel={[name, saleDate(sale.sale_date), amount, label, sale.waiting_scan && 'packs to scan']
        .filter(Boolean)
        .join(', ')}
      className="flex-row items-center gap-4 p-4 active:bg-background"
    >
      <View className="flex-1">
        <Text className="font-body-medium text-body text-ink" numberOfLines={1}>
          {name}
        </Text>
        <Text className="font-body text-caption text-muted">
          {saleDate(sale.sale_date, false)}
          {sale.waiting_scan ? ', packs to scan' : ''}
        </Text>
      </View>
      <View className="items-end">
        <Text className={`text-body ${cancelled ? 'font-body text-muted line-through' : 'font-body-semibold text-ink'}`}>
          {amount}
        </Text>
        <Text className={`font-body text-caption ${open ? 'text-warning' : 'text-muted'}`}>{label}</Text>
      </View>
    </Pressable>
  );
}
