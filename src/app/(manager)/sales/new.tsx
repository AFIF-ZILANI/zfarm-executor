import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useNetworkState } from 'expo-network';

import { AddStockSheet } from '@/components/add-stock-sheet';
import { PriceSheet, SheetModal } from '@/components/price-sheet';
import { ScanModeField } from '@/components/scan-parts';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { FormScreen } from '@/components/ui/form-screen';
import { Icon } from '@/components/ui/icon';
import { QrScanner } from '@/components/ui/qr-scanner';
import { StatusPill } from '@/components/ui/status-pill';
import { AppText } from '@/components/ui/text';
import { Spacing } from '@/constants/theme';
import { ApiError, apiFetch } from '@/lib/api';
import {
  addBottle,
  addStockLine,
  avgCost,
  belowCost,
  billTotals,
  canChangeWarehouse,
  lineKey,
  lineNet,
  lineQuantity,
  lineSettled,
  removeLine,
  setPrice,
  setPriceLater,
  type Line,
} from '@/lib/basket';
import { useBasket } from '@/lib/basket-store';
import { formatMoney } from '@/lib/format';
import type { Mode } from '@/lib/scan-actions';
import { useScanSession } from '@/lib/use-scan-session';
import type { CounterUnit } from '@/lib/types';

const quantityText = (l: Line) =>
  l.kind === 'QR'
    ? `${l.unit_ids.length} ${l.unit_ids.length === 1 ? 'bottle' : 'bottles'}`
    : `${l.quantity} ${l.unit.toLowerCase()}`;

const discountText = (l: Line) =>
  l.discount ? (l.discount.type === 'FLAT' ? `${formatMoney(l.discount.value)} off` : `${l.discount.value}% off`) : null;

/**
 * The basket: scan QR bottles (a price pop-up opens for the first bottle of each item), add bought stock by hand,
 * and see everything in one table with each item's purchase cost beside its price. Nothing reaches the server
 * until Save on the next screen. docs/superpowers/specs/2026-12-03-mobile-counter-sale-design.md.
 */
export default function NewSaleScreen() {
  const network = useNetworkState();
  const offline = network.isConnected === false;
  const { basket, update } = useBasket();

  const [scanning, setScanning] = useState(false);
  const [mode, setMode] = useState<Mode>('auto');
  // Items whose first bottle was just scanned and are waiting for the price pop-up, oldest first.
  const [priceQueue, setPriceQueue] = useState<string[]>([]);
  const [editKey, setEditKey] = useState<string | null>(null);
  const [addingStock, setAddingStock] = useState(false);

  const session = useScanSession({
    plan: { action: 'sell' },
    mode,
    confirmLabel: 'Add to sale',
    commit: async (unit) => {
      const info = await apiFetch<CounterUnit>(`/counter/units/${unit.id}`);
      // The scan check lets a sold pack through (the Sold packs screen needs that); here it is never right.
      if (info.status === 'SOLD') throw new ApiError(409, { detail: 'Already sold.' });
      if (info.status === 'IN_USE') throw new ApiError(409, { detail: 'This pack has been opened.' });
      if (info.status !== 'BOUND') throw new ApiError(409, { detail: 'This pack is not in stock.' });
      let first = false;
      update((b) => {
        const added = addBottle(b, info);
        first = added.firstOfItem;
        return added.basket;
      });
      if (first) setPriceQueue((q) => [...q, `qr:${info.item_id}`]);
    },
  });

  const closeScanner = () => {
    session.close();
    setScanning(false);
    setPriceQueue([]);
  };

  const headKey = priceQueue[0];
  const headLine = headKey ? basket.lines.find((l) => lineKey(l) === headKey) : undefined;
  const editLine = editKey ? basket.lines.find((l) => lineKey(l) === editKey) : undefined;
  const totals = billTotals(basket);
  const unpriced = basket.lines.filter((l) => !lineSettled(l)).length;

  return (
    <FormScreen
      title="New sale"
      submit={{
        label: !totals
          ? 'Next'
          : totals.later > 0
            ? `Next · ${totals.later} to price later`
            : `Next · ${formatMoney(totals.total)}`,
        onPress: () => router.push('/sales/checkout' as Href),
        disabled: basket.lines.length === 0 || unpriced > 0,
        reason:
          basket.lines.length === 0
            ? 'Scan or add something to sell'
            : unpriced > 0
              ? `Set a price for ${unpriced} ${unpriced === 1 ? 'item' : 'items'}, or choose Price later`
              : undefined,
      }}
    >
      <View style={styles.actions}>
        <ScanModeField value={mode} onChange={setMode} />
        <Button
          label="Scan bottles"
          icon="camera"
          onPress={() => setScanning(true)}
          disabled={offline}
        />
        {offline ? (
          <AppText variant="caption" color="critical">
            Scanning needs a connection. Each bottle is checked against the server.
          </AppText>
        ) : null}
        <Button variant="secondary" label="Add stock item" icon="plus" onPress={() => setAddingStock(true)} disabled={offline} />
      </View>

      {basket.lines.length === 0 ? (
        <EmptyState
          icon="shopping-bag"
          tint="primarySoft"
          title="Nothing in this sale yet."
          body="Scan the bottles the customer took, or add feed and other stock by hand."
        />
      ) : (
        <View style={styles.list}>
          {basket.lines.map((l) => {
            const key = lineKey(l);
            const net = lineNet(l);
            const cost = avgCost(l);
            return (
              <Card key={key}>
                <View style={styles.head}>
                  <View style={styles.flex}>
                    <AppText variant="bodyStrong" numberOfLines={2}>
                      {l.item_name}
                    </AppText>
                    <AppText variant="caption" color="muted">
                      {quantityText(l)}
                      {cost !== null ? ` · cost ${formatMoney(cost)} each` : ' · cost unknown'}
                    </AppText>
                  </View>
                  <Pressable
                    onPress={() => update((b) => removeLine(b, key))}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${l.item_name}`}
                    hitSlop={12}
                  >
                    <Icon name="x" size={20} color="muted" />
                  </Pressable>
                </View>
                <Pressable
                  onPress={() => setEditKey(key)}
                  accessibilityRole="button"
                  accessibilityLabel={`Edit price of ${l.item_name}`}
                  style={styles.priceRow}
                >
                  {l.unit_price === null ? (
                    <AppText variant="bodyStrong" color="warning" style={styles.flex}>
                      {l.price_later ? 'Price later' : 'Set price'}
                    </AppText>
                  ) : (
                    <View style={styles.flex}>
                      <AppText variant="bodyStrong">
                        {formatMoney(l.unit_price)} each{discountText(l) ? ` · ${discountText(l)}` : ''}
                      </AppText>
                    </View>
                  )}
                  {net !== null ? <AppText variant="h2">{formatMoney(net)}</AppText> : null}
                  <Icon name="edit-2" size={16} color="muted" />
                </Pressable>
                {belowCost(l) ? <StatusPill status="LOW" label="At or below cost" /> : null}
              </Card>
            );
          })}
        </View>
      )}

      <QrScanner
        key={session.generation}
        open={scanning}
        onClose={closeScanner}
        context="New sale"
        onScan={session.onScan}
        rows={session.rows}
        onScanned={session.onScanned}
        pending={session.pending}
        offline={offline}
        parallel={session.parallel}
        overlay={
          headLine ? (
            <PriceSheet
              key={headKey}
              title={headLine.item_name}
              quantity={lineQuantity(headLine)}
              cost={avgCost(headLine)}
              costNote="what this bottle cost"
              initialPrice={headLine.unit_price ?? (headLine.kind === 'QR' ? headLine.last_price : null)}
              initialDiscount={headLine.discount}
              confirmLabel="Add price"
              onConfirm={(price, discount) => {
                update((b) => setPrice(b, headKey!, price, discount));
                setPriceQueue((q) => q.slice(1));
              }}
              onLater={() => {
                update((b) => setPriceLater(b, headKey!));
                setPriceQueue((q) => q.slice(1));
              }}
            />
          ) : null
        }
      />

      <SheetModal visible={editLine !== undefined} onClose={() => setEditKey(null)}>
        {editLine ? (
          <PriceSheet
            key={editKey}
            title={editLine.item_name}
            quantity={lineQuantity(editLine)}
            cost={avgCost(editLine)}
            {...(editLine.kind === 'QR' && editLine.costs.length > 1 ? { costNote: `average of ${editLine.costs.length} bottles` } : {})}
            initialPrice={editLine.unit_price ?? (editLine.kind === 'QR' ? editLine.last_price : null)}
            initialDiscount={editLine.discount}
            confirmLabel="Save price"
            onConfirm={(price, discount) => {
              update((b) => setPrice(b, editKey!, price, discount));
              setEditKey(null);
            }}
            onLater={() => {
              update((b) => setPriceLater(b, editKey!));
              setEditKey(null);
            }}
          />
        ) : null}
      </SheetModal>

      <AddStockSheet
        visible={addingStock}
        warehouseId={basket.warehouse_id}
        warehouseLocked={!canChangeWarehouse(basket)}
        onWarehouse={(id) => update((b) => ({ ...b, warehouse_id: id }))}
        onClose={() => setAddingStock(false)}
        onAdd={(line) => update((b) => addStockLine(b, line))}
      />
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  actions: { gap: Spacing.md, marginBottom: Spacing.lg },
  list: { gap: Spacing.md },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.md },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, marginTop: Spacing.md },
});
