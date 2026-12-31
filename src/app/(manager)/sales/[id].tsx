/** @jsxImportSource nativewind */
import { Fragment, useState } from 'react';
import { Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';

import { SheetModal } from '@/components/price-sheet';
import { MoneyRow, SoldPacksRow, discountText, saleDate } from '@/components/sale-parts';
import { Button } from '@/components/ui/button';
import { LoadFailed } from '@/components/ui/empty-state';
import { HeroTitle } from '@/components/ui/form-screen';
import { Glass } from '@/components/ui/glass';
import { NumberField } from '@/components/ui/number-field';
import { Divider, HeroBar, ListCard, Page, SectionHead, StateCard } from '@/components/ui/page';
import { Skeleton } from '@/components/ui/skeleton';
import { WithSubmitBar } from '@/components/ui/submit-bar';
import { AppText } from '@/components/ui/text';
import { Spacing } from '@/constants/theme';
import { ApiError, apiFetch, useGetData } from '@/lib/api';
import { formatMoney, parseMoney } from '@/lib/format';
import { goBack } from '@/lib/nav';
import type { CounterSaleDetail } from '@/lib/types';

/** One of this manager's own sales, read-only: lines at their sold prices, discounts, scan progress and payments.
 *  Never shows what the stock cost the farm. */
export default function SaleDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const sale = useGetData<CounterSaleDetail>(`/counter/sales/${id}`, ['counter-sales', id]);
  const s = sale.data;
  const [pricing, setPricing] = useState(false);
  const pending = s?.lines.filter((l) => l.price_pending) ?? [];
  const billDiscount = s ? discountText(s.discount_type, s.discount_value) : null;

  const hero = (
    <>
      <HeroTitle
        title={s ? (s.customer_name ?? 'Walk-in') : 'Sale'}
        subtitle={s ? saleDate(s.sale_date) : undefined}
        leading="back"
        onLeave={goBack}
      />
      {s ? <SaleHero sale={s} pending={pending.length} /> : null}
    </>
  );

  return (
    <WithSubmitBar
      bar={pending.length > 0 ? { label: 'Set prices', icon: 'tag', onPress: () => setPricing(true) } : undefined}
    >
      <Page hero={hero} onRefresh={() => sale.refetch()}>
        {!s ? (
          <StateCard>
            {sale.isError ? (
              <LoadFailed what="this sale" onRetry={() => void sale.refetch()} />
            ) : (
              <View className="gap-6 p-4">
                <Skeleton height={48} />
                <Skeleton height={48} />
              </View>
            )}
          </StateCard>
        ) : (
          <>
            {s.waiting_scan ? (
              <View className="mt-6">
                <ListCard>
                  <SoldPacksRow note="Some bottles on this sale still need scanning out" />
                </ListCard>
              </View>
            ) : null}

            <SectionHead title="Items" note={String(s.lines.length)} />
            <ListCard>
              {s.lines.map((l, i) => (
                <Fragment key={l.id ?? i}>
                  {i > 0 ? <Divider /> : null}
                  <LineRow line={l} coded={s.kind === 'CODED'} />
                </Fragment>
              ))}
              {billDiscount ? (
                <View className="border-t border-line p-4">
                  <MoneyRow label="Discount on the bill" value={billDiscount} />
                </View>
              ) : null}
            </ListCard>

            {s.payments.length > 0 ? (
              <>
                <SectionHead title="Payments" note={String(s.payments.length)} />
                <ListCard>
                  {s.payments.map((p, i) => (
                    <Fragment key={i}>
                      {i > 0 ? <Divider /> : null}
                      <View className="flex-row items-center gap-4 p-4">
                        <View className="flex-1">
                          <Text className="font-body-medium text-body text-ink" numberOfLines={1}>
                            {p.account ?? 'Payment'}
                          </Text>
                          <Text className="font-body text-caption text-muted">{saleDate(p.date)}</Text>
                        </View>
                        <Text className="font-body-semibold text-body text-ink">{formatMoney(p.amount)}</Text>
                      </View>
                    </Fragment>
                  ))}
                </ListCard>
              </>
            ) : null}
          </>
        )}
      </Page>
      <SheetModal visible={pricing} onClose={() => setPricing(false)}>
        {pricing && s ? <SetPrices saleId={s.id} lines={pending} onDone={() => setPricing(false)} /> : null}
      </SheetModal>
    </WithSubmitBar>
  );
}

/** The bill as one figure, then how much of it has come in. Until every item has a price the due isn't known, so
 *  it says what is missing instead. */
function SaleHero({ sale, pending }: { sale: CounterSaleDetail; pending: number }) {
  const total = parseMoney(sale.total);
  const cancelled = sale.status === 'CANCELLED';
  const label = cancelled ? 'Cancelled' : sale.price_pending ? 'Priced so far' : 'Total';
  return (
    <Glass tone="hero" style={{ marginTop: Spacing.xxl }}>
      <View className="gap-2 p-4">
        <View>
          <Text
            className="font-body-semibold text-hero text-onHero"
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {formatMoney(sale.total)}
          </Text>
          <Text className="font-body text-caption text-onHero">{label}</Text>
        </View>
        {cancelled ? null : sale.price_pending ? (
          <Text className="font-body-medium text-caption text-onHero">
            {pending} {pending === 1 ? 'item needs' : 'items need'} a price. Any advance the customer gave is used once it
            is set.
          </Text>
        ) : (
          <>
            <HeroBar ratio={total > 0 ? Math.min(1, Math.max(0, parseMoney(sale.paid) / total)) : 1} />
            <View className="flex-row justify-between gap-4">
              <Text className="font-body text-caption text-onHero">Paid {formatMoney(sale.paid)}</Text>
              <Text className="font-body-medium text-caption text-onHero">
                {parseMoney(sale.due) > 0 ? `Due ${formatMoney(sale.due)}` : 'Nothing due'}
              </Text>
            </View>
          </>
        )}
      </View>
    </Glass>
  );
}

function LineRow({ line: l, coded }: { line: CounterSaleDetail['lines'][number]; coded: boolean }) {
  const quantity = parseMoney(l.quantity);
  const unit = l.unit ? ` ${l.unit.toLowerCase()}` : coded ? (quantity === 1 ? ' bottle' : ' bottles') : '';
  const note = [
    `${quantity}${unit}${l.price_pending ? '' : ` × ${formatMoney(l.unit_price)}`}`,
    discountText(l.discount_type, l.discount_value),
    coded ? `${l.scanned} of ${quantity} scanned` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <View className="flex-row items-center gap-4 p-4">
      <View className="flex-1">
        <Text className="font-body-medium text-body text-ink" numberOfLines={2}>
          {l.item_name}
        </Text>
        <Text className="font-body text-caption text-muted">{note}</Text>
      </View>
      {l.price_pending ? (
        <Text className="font-body-medium text-caption text-warning">Price later</Text>
      ) : (
        <Text className="font-body-semibold text-body text-ink">{formatMoney(l.total_price)}</Text>
      )}
    </View>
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
    <View className="gap-4">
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
