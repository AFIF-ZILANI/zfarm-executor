import { Alert, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { router, type Href } from 'expo-router';

import { Screen } from '@/components/ui/screen';
import { Header } from '@/components/ui/header';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { EmptyState, LoadFailed } from '@/components/ui/empty-state';
import { Icon } from '@/components/ui/icon';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusPill } from '@/components/ui/status-pill';
import { AppText } from '@/components/ui/text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useGetData } from '@/lib/api';
import { useBasket } from '@/lib/basket-store';
import { formatMoney, parseMoney } from '@/lib/format';
import { waitingCount } from '@/lib/sale-scan';
import type { CounterSaleRow, ScanSale } from '@/lib/types';

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/**
 * Everything about regular sales in one place: start (or carry on with) a sale, the QR sales waiting to be
 * scanned out, and this manager's recent sales. docs/superpowers/specs/2026-12-03-mobile-counter-sale-design.md.
 */
export default function SalesScreen() {
  const theme = useTheme();
  const { basket, discard } = useBasket();
  const scans = useGetData<ScanSale[]>('/sale-scans', ['sale-scans']);
  const recent = useGetData<CounterSaleRow[]>('/counter/sales', ['counter-sales']);

  const waiting = waitingCount(scans.data ?? []);
  const inBasket = basket.lines.length;

  const confirmDiscard = () =>
    Alert.alert('Discard this sale?', 'Everything you scanned and priced is thrown away. Nothing has been saved.', [
      { text: 'Keep it', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: discard },
    ]);

  return (
    <Screen
      refreshControl={
        <RefreshControl
          refreshing={recent.isRefetching}
          onRefresh={() => {
            void recent.refetch();
            void scans.refetch();
          }}
          tintColor={theme.primary}
        />
      }
    >
      <Header title="Sales" leading="back" />

      <View style={styles.actions}>
        <Button
          label={inBasket > 0 ? `Continue sale · ${inBasket} ${inBasket === 1 ? 'item' : 'items'}` : 'New sale'}
          icon="shopping-bag"
          onPress={() => router.push('/sales/new' as Href)}
        />
        {inBasket > 0 ? <Button variant="ghost" label="Discard basket" onPress={confirmDiscard} block /> : null}
      </View>

      <Pressable
        onPress={() => router.push('/sell-scan' as Href)}
        accessibilityRole="button"
        accessibilityLabel={`Sold packs, ${waiting} waiting`}
      >
        <Card style={styles.row}>
          <View style={styles.flex}>
            <AppText variant="bodyStrong">Sold packs</AppText>
            <AppText variant="caption" color="muted">
              QR sales recorded on the dashboard, waiting to be scanned out
            </AppText>
          </View>
          {waiting > 0 ? (
            <AppText variant="h2" color="primary">
              {waiting}
            </AppText>
          ) : null}
          <Icon name="chevron-right" size={20} color="muted" />
        </Card>
      </Pressable>

      <View style={styles.sectionHead}>
        <AppText variant="h2">My recent sales</AppText>
        <AppText variant="caption" color="muted">
          Last 30 days
        </AppText>
      </View>

      {recent.isLoading ? (
        <View style={styles.list}>
          <Skeleton height={72} />
          <Skeleton height={72} />
        </View>
      ) : recent.isError && !recent.data ? (
        <LoadFailed compact={false} what="your sales" onRetry={() => void recent.refetch()} />
      ) : (recent.data ?? []).length === 0 ? (
        <EmptyState
          icon="shopping-bag"
          tint="primarySoft"
          title="No sales yet."
          body="Sales you save on this phone show up here."
        />
      ) : (
        <View style={styles.list}>
          {(recent.data ?? []).map((s) => (
            <Pressable
              key={s.id}
              onPress={() => router.push(`/sales/${s.id}` as Href)}
              accessibilityRole="button"
              accessibilityLabel={`${s.customer_name ?? 'Walk-in'}, ${formatMoney(s.total)}`}
            >
              <Card style={styles.row}>
                <View style={styles.flex}>
                  <AppText variant="bodyStrong" numberOfLines={1}>
                    {s.customer_name ?? 'Walk-in'}
                  </AppText>
                  <AppText variant="caption" color="muted">
                    {formatDate(s.sale_date)}
                    {s.waiting_scan ? ' · packs to scan' : ''}
                  </AppText>
                </View>
                <View style={styles.amounts}>
                  <AppText variant="bodyStrong">{s.price_pending ? '—' : formatMoney(s.total)}</AppText>
                  {s.status === 'CANCELLED' ? (
                    <StatusPill status="CANCELLED" />
                  ) : s.price_pending ? (
                    <StatusPill status="PENDING" label="Set price" />
                  ) : parseMoney(s.due) > 0 ? (
                    <StatusPill status="PENDING" label={`Due ${formatMoney(s.due)}`} />
                  ) : (
                    <StatusPill status="DONE" label="Paid" />
                  )}
                </View>
              </Card>
            </Pressable>
          ))}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  actions: { gap: Spacing.xs, marginTop: Spacing.md, marginBottom: Spacing.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  amounts: { alignItems: 'flex-end', gap: Spacing.xs },
  sectionHead: { marginTop: Spacing.xl, marginBottom: Spacing.md, gap: Spacing.xs },
  list: { gap: Spacing.md },
});
