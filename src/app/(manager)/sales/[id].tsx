import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';

import { SheetModal } from '@/components/price-sheet';
import { Button } from '@/components/ui/button';
import { NumberField } from '@/components/ui/number-field';
import { Screen } from '@/components/ui/screen';
import { Header } from '@/components/ui/header';
import { Card } from '@/components/ui/card';
import { LoadFailed } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusPill } from '@/components/ui/status-pill';
import { AppText } from '@/components/ui/text';
import { Spacing } from '@/constants/theme';
import { ApiError, apiFetch, useGetData } from '@/lib/api';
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
  const [pricing, setPricing] = useState(false);
  const pending = s?.lines.filter((l) => l.price_pending) ?? [];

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
            {s.status === 'CANCELLED' ? (
              <StatusPill status="CANCELLED" />
            ) : s.price_pending ? (
              <StatusPill status="PENDING" label="Price pending" />
            ) : null}
          </View>

          {pending.length > 0 ? (
            <Card>
              <AppText variant="bodyStrong" color="warning">
                {pending.length} {pending.length === 1 ? 'item needs' : 'items need'} a price
              </AppText>
              <AppText variant="caption" color="muted">
                Any advance the customer gave is used on this sale once it is priced.
              </AppText>
              <Button label="Set prices" icon="tag" onPress={() => setPricing(true)} />
            </Card>
          ) : null}

          <Card eyebrow="Items">
            {s.lines.map((l, i) => (
              <View key={l.id ?? i} style={styles.item}>
                <View style={styles.line}>
                  <AppText variant="bodyStrong" style={styles.flex} numberOfLines={2}>
                    {l.item_name}
                  </AppText>
                  <AppText variant="bodyStrong" color={l.price_pending ? 'warning' : 'ink'}>
                    {l.price_pending ? 'Price later' : formatMoney(l.total_price)}
                  </AppText>
                </View>
                <AppText variant="caption" color="muted">
                  {parseMoney(l.quantity)}
                  {l.unit ? ` ${l.unit.toLowerCase()}` : s.kind === 'CODED' ? ' bottles' : ''}
                  {l.price_pending ? '' : ` × ${formatMoney(l.unit_price)}`}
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
            <Row label={s.price_pending ? 'Priced so far' : 'Total'} value={formatMoney(s.total)} strong />
            {s.price_pending ? null : (
              <>
                <Row label="Paid" value={formatMoney(s.paid)} />
                <Row label="Due" value={formatMoney(s.due)} strong />
              </>
            )}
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
      <SheetModal visible={pricing} onClose={() => setPricing(false)}>
        {pricing && s ? <SetPrices saleId={s.id} lines={pending} onDone={() => setPricing(false)} /> : null}
      </SheetModal>
    </Screen>
  );
}

/** Prices for the lines the sale was saved without. The server works the total out again and uses the customer's
 *  advance on it (docs/superpowers/specs/2026-12-25-price-later-sales-design.md). */
function SetPrices({
  saleId,
  lines,
  onDone,
}: {
  saleId: string;
  lines: CounterSaleDetail['lines'];
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = lines.every((l) => Number(prices[l.id]) > 0);
  const total = lines.reduce((sum, l) => sum + parseMoney(l.quantity) * (Number(prices[l.id]) || 0), 0);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await apiFetch(`/counter/sales/${saleId}/prices`, {
        method: 'PATCH',
        body: JSON.stringify({ lines: lines.map((l) => ({ id: l.id, unit_price: Number(prices[l.id]) })) }),
      });
      for (const queryKey of [['counter-sales'], ['counter-customers']]) void queryClient.invalidateQueries({ queryKey });
      onDone();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't save. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.stack}>
      <AppText variant="h2">Set prices</AppText>
      {lines.map((l, i) => (
        <NumberField
          key={l.id}
          label={`${l.item_name} · ${parseMoney(l.quantity)}${l.unit ? ` ${l.unit.toLowerCase()}` : ' bottles'}, price for each`}
          value={prices[l.id] ?? ''}
          onChangeText={(v) => setPrices((p) => ({ ...p, [l.id]: v }))}
          autoFocus={i === 0}
        />
      ))}
      {total > 0 ? (
        <AppText variant="bodyStrong">These items come to {formatMoney(total)}</AppText>
      ) : null}
      {error ? (
        <AppText variant="body" color="critical">
          {error}
        </AppText>
      ) : null}
      <Button label="Save prices" onPress={() => void save()} disabled={!ready} loading={saving} />
    </View>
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
