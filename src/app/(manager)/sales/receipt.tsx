import { StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams, type Href } from 'expo-router';

import { Screen } from '@/components/ui/screen';
import { Header } from '@/components/ui/header';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { AppText } from '@/components/ui/text';
import { Spacing } from '@/constants/theme';
import { formatMoney, parseMoney } from '@/lib/format';
import type { CounterSaleResult } from '@/lib/types';

function read(raw: string | undefined): CounterSaleResult | null {
  try {
    return raw ? (JSON.parse(raw) as CounterSaleResult) : null;
  } catch {
    return null;
  }
}

/** What was just saved: the bill as one figure, however many sales it became. */
export default function ReceiptScreen() {
  const { result, later, advance } = useLocalSearchParams<{ result?: string; later?: string; advance?: string }>();
  const sale = read(result);
  const laterCount = Number(later) || 0;
  const advanceTaken = Number(advance) || 0;

  return (
    <Screen>
      <Header title="Sale saved" />
      {sale ? (
        <>
          <Card eyebrow="Bill" style={styles.card}>
            <Row label="Items" value={formatMoney(sale.subtotal)} />
            {parseMoney(sale.discount) > 0 ? <Row label="Discounts" value={`−${formatMoney(sale.discount)}`} /> : null}
            {laterCount > 0 ? (
              <>
                <Row label="Priced so far" value={formatMoney(sale.total)} strong />
                <Row label="Advance taken" value={formatMoney(advanceTaken)} />
              </>
            ) : (
              <>
                <Row label="Total" value={formatMoney(sale.total)} strong />
                <Row label="Paid" value={formatMoney(sale.paid)} />
                <Row label="Due" value={formatMoney(sale.due)} strong />
              </>
            )}
          </Card>
          {laterCount > 0 ? (
            <AppText variant="bodyStrong" color="warning" style={styles.note}>
              {laterCount} {laterCount === 1 ? 'item needs' : 'items need'} a price. Open the sale from Recent sales to set
              it.
            </AppText>
          ) : null}
          <AppText variant="caption" color="muted" style={styles.note}>
            {sale.bottles > 0 ? `${sale.bottles} ${sale.bottles === 1 ? 'bottle' : 'bottles'} sold and taken out of stock. ` : ''}
            {sale.sales.length === 1 ? 'Recorded as 1 sale.' : `Recorded as ${sale.sales.length} sales (QR items and stock items).`}
          </AppText>
        </>
      ) : (
        <EmptyState icon="check-circle" tint="tintGreen" title="Saved." body="The sale is in your recent sales." />
      )}
      <View style={styles.actions}>
        <Button label="New sale" icon="plus" onPress={() => router.replace('/sales/new' as Href)} />
        <Button variant="ghost" label="Back to Sales" onPress={() => router.replace('/sales' as Href)} block />
      </View>
    </Screen>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={styles.row}>
      <AppText variant={strong ? 'bodyStrong' : 'body'} color={strong ? 'ink' : 'muted'}>
        {label}
      </AppText>
      <AppText variant={strong ? 'h2' : 'body'}>{value}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: Spacing.md },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingVertical: Spacing.xs },
  note: { marginTop: Spacing.md },
  actions: { gap: Spacing.xs, marginTop: Spacing.xl },
});
