import { StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';

import { Screen } from '@/components/ui/screen';
import { Header } from '@/components/ui/header';
import { Card } from '@/components/ui/card';
import { LoadFailed } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusPill } from '@/components/ui/status-pill';
import { AppText } from '@/components/ui/text';
import { Spacing } from '@/constants/theme';
import { useGetData } from '@/lib/api';
import { formatMoney, parseMoney } from '@/lib/format';
import type { CounterSaleDetail } from '@/lib/types';

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

const discountText = (type: 'FLAT' | 'PERCENT' | null, value: string | null) =>
  type === null || value === null ? null : type === 'FLAT' ? `${formatMoney(value)} off` : `${parseMoney(value)}% off`;

/** One of this manager's own sales, read-only: lines at their sold prices, discounts, scan progress and payments.
 *  Never shows what the stock cost the farm. */
export default function SaleDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const sale = useGetData<CounterSaleDetail>(`/counter/sales/${id}`, ['counter-sales', id]);
  const s = sale.data;

  return (
    <Screen>
      <Header title="Sale" leading="back" />
      {sale.isError && !s ? (
        <LoadFailed compact={false} what="this sale" onRetry={() => void sale.refetch()} />
      ) : !s ? (
        <View style={styles.stack}>
          <Skeleton height={96} />
          <Skeleton height={160} />
        </View>
      ) : (
        <View style={styles.stack}>
          <View style={styles.head}>
            <View style={styles.flex}>
              <AppText variant="h2">{s.customer_name ?? 'Walk-in'}</AppText>
              <AppText variant="caption" color="muted">
                {formatDate(s.sale_date)}
              </AppText>
            </View>
            {s.status === 'CANCELLED' ? <StatusPill status="CANCELLED" /> : null}
          </View>

          <Card eyebrow="Items">
            {s.lines.map((l, i) => (
              <View key={i} style={styles.item}>
                <View style={styles.line}>
                  <AppText variant="bodyStrong" style={styles.flex} numberOfLines={2}>
                    {l.item_name}
                  </AppText>
                  <AppText variant="bodyStrong">{formatMoney(l.total_price)}</AppText>
                </View>
                <AppText variant="caption" color="muted">
                  {parseMoney(l.quantity)}
                  {l.unit ? ` ${l.unit.toLowerCase()}` : s.kind === 'CODED' ? ' bottles' : ''} × {formatMoney(l.unit_price)}
                  {discountText(l.discount_type, l.discount_value) ? ` · ${discountText(l.discount_type, l.discount_value)}` : ''}
                  {s.kind === 'CODED' ? ` · ${l.scanned} of ${parseMoney(l.quantity)} scanned` : ''}
                </AppText>
              </View>
            ))}
          </Card>

          <Card eyebrow="Money">
            {discountText(s.discount_type, s.discount_value) ? (
              <Row label="Bill discount" value={discountText(s.discount_type, s.discount_value)!} />
            ) : null}
            <Row label="Total" value={formatMoney(s.total)} strong />
            <Row label="Paid" value={formatMoney(s.paid)} />
            <Row label="Due" value={formatMoney(s.due)} strong />
            {s.payments.map((p, i) => (
              <AppText key={i} variant="caption" color="muted">
                {formatDate(p.date)} · {formatMoney(p.amount)}
                {p.account ? ` into ${p.account}` : ''}
              </AppText>
            ))}
          </Card>

          {s.waiting_scan ? (
            <AppText variant="caption" color="muted">
              Some bottles on this sale still need scanning out. Open Sold packs from the Sales screen.
            </AppText>
          ) : null}
        </View>
      )}
    </Screen>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={styles.line}>
      <AppText variant={strong ? 'bodyStrong' : 'body'} color={strong ? 'ink' : 'muted'}>
        {label}
      </AppText>
      <AppText variant={strong ? 'h2' : 'body'}>{value}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  stack: { gap: Spacing.md, marginTop: Spacing.md },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  item: { gap: Spacing.xs, paddingVertical: Spacing.xs },
  line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: Spacing.md },
});
