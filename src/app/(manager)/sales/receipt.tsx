/** @jsxImportSource nativewind */
import { Text, View } from 'react-native';
import { router, useLocalSearchParams, type Href } from 'expo-router';

import { MoneyRow } from '@/components/sale-parts';
import { EmptyState } from '@/components/ui/empty-state';
import { HeroTitle } from '@/components/ui/form-screen';
import { Glass } from '@/components/ui/glass';
import { HeroFigure, HeroRule, ListCard, Page, StateCard } from '@/components/ui/page';
import { WithSubmitBar } from '@/components/ui/submit-bar';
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

const toSales = () => router.replace('/sales' as Href);

/** What was just saved: the bill as one figure, however many sales it became. */
export default function ReceiptScreen() {
  const { result, later, advance } = useLocalSearchParams<{ result?: string; later?: string; advance?: string }>();
  const sale = read(result);
  const laterCount = Number(later) || 0;

  const hero = (
    <>
      <HeroTitle title="Sale saved" leading="close" leadingLabel="Back to Sales" onLeave={toSales} />
      {sale ? (
        <Glass tone="hero" style={{ marginTop: Spacing.xxl }}>
          <View className="p-4">
            <Text className="font-body-semibold text-hero text-onHero" numberOfLines={1} adjustsFontSizeToFit>
              {formatMoney(sale.total)}
            </Text>
            <Text className="font-body text-caption text-onHero">{laterCount > 0 ? 'Priced so far' : 'Total'}</Text>
          </View>
          <View className="mx-4 h-px bg-onHero/30" />
          <View className="flex-row">
            {laterCount > 0 ? (
              <>
                <HeroFigure value={formatMoney(Number(advance) || 0)} label="Advance taken" />
                <HeroRule />
                <HeroFigure value={String(laterCount)} label={laterCount === 1 ? 'Needs a price' : 'Need a price'} />
              </>
            ) : (
              <>
                <HeroFigure value={formatMoney(sale.paid)} label="Paid" />
                <HeroRule />
                <HeroFigure value={formatMoney(sale.due)} label="Due" />
              </>
            )}
          </View>
        </Glass>
      ) : null}
    </>
  );

  return (
    <WithSubmitBar
      bar={{
        label: 'New sale',
        icon: 'plus',
        onPress: () => router.replace('/sales/new' as Href),
        secondary: { label: 'Back to Sales', onPress: toSales },
      }}
    >
      <Page hero={hero}>
        {sale ? (
          <View className="mt-6 gap-4">
            <ListCard>
              <View className="gap-2 p-4">
                <MoneyRow label="Items" value={formatMoney(sale.subtotal)} />
                {parseMoney(sale.discount) > 0 ? (
                  <MoneyRow label="Discounts" value={`−${formatMoney(sale.discount)}`} />
                ) : null}
                <MoneyRow label={laterCount > 0 ? 'Priced so far' : 'Total'} value={formatMoney(sale.total)} strong />
              </View>
            </ListCard>
            {laterCount > 0 ? (
              <Text className="font-body-medium text-caption text-warning">
                {laterCount} {laterCount === 1 ? 'item needs' : 'items need'} a price. Open the sale from My recent sales
                to set it.
              </Text>
            ) : null}
            <Text className="font-body text-caption text-muted">
              {sale.bottles > 0
                ? `${sale.bottles} ${sale.bottles === 1 ? 'bottle' : 'bottles'} sold and taken out of stock. `
                : ''}
              {sale.sales.length === 1
                ? 'Recorded as 1 sale.'
                : `Recorded as ${sale.sales.length} sales (QR items and stock items).`}
            </Text>
          </View>
        ) : (
          <StateCard>
            <EmptyState
              compact
              icon="check-circle"
              tint="tintGreen"
              title="Saved."
              body="The sale is in your recent sales."
            />
          </StateCard>
        )}
      </Page>
    </WithSubmitBar>
  );
}
