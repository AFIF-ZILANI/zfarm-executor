import { Fragment, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useNetworkState } from 'expo-network';

import { AddStockSheet } from '@/components/add-stock-sheet';
import { PriceSheet, SheetModal } from '@/components/price-sheet';
import { discountText } from '@/components/sale-parts';
import { OfflineNote, ScanModeField } from '@/components/scan-parts';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { FormCard } from '@/components/ui/form-card';
import { FormScreen } from '@/components/ui/form-screen';
import { Icon } from '@/components/ui/icon';
import { Divider, ListCard, SectionHead } from '@/components/ui/page';
import { QrScanner, type ScanLabels } from '@/components/ui/qr-scanner';
import { AppText } from '@/components/ui/text';
import { FontFamily, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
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

const LABELS: ScanLabels = {
  done: 'added',
  flashOk: 'Added',
  offlineTitle: 'Selling needs a connection.',
  offlineBody: 'Each pack is checked against the server as you scan.',
  hint: 'Point the camera at a bottle. The camera stays open, so scan one after another.',
  // Never shown: a sale has no set number of bottles.
  full: 'All added',
};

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
  const unpriced = basket.lines.filter((l) => !lineSettled(l));

  return (
    <FormScreen
      title="New sale"
      submit={
        // An empty sale says what to do in its own card; a line without a price is opened to be priced.
        basket.lines.length === 0
          ? undefined
          : unpriced.length > 0
            ? {
                label: `Set ${unpriced.length} ${unpriced.length === 1 ? 'price' : 'prices'}`,
                onPress: () => setEditKey(lineKey(unpriced[0]!)),
              }
            : {
                label:
                  totals && totals.later > 0
                    ? `Next, ${totals.later} to price later`
                    : `Next, ${formatMoney(totals?.total ?? 0)}`,
                onPress: () => router.push('/sales/checkout' as Href),
              }
      }
    >
      <View style={styles.actions}>
        <View style={styles.flex}>
          <Button label="Scan" icon="camera" onPress={() => setScanning(true)} disabled={offline} />
        </View>
        <View style={styles.flex}>
          <Button
            variant="secondary"
            label="Add stock"
            icon="plus"
            onPress={() => setAddingStock(true)}
            disabled={offline}
            block
            tall
          />
        </View>
      </View>
      {offline ? <OfflineNote what="Selling" /> : null}

      {basket.lines.length === 0 ? (
        <ListCard>
          <EmptyState
            compact
            icon="shopping-bag"
            tint="surfaceAlt"
            title="Nothing in this sale yet."
            body="Scan the bottles the customer took, or add feed and other stock by hand."
          />
        </ListCard>
      ) : (
        <View style={styles.basket}>
          <SectionHead title="In this sale" note={String(basket.lines.length)} />
          <ListCard>
            {basket.lines.map((l, i) => (
              <Fragment key={lineKey(l)}>
                {i > 0 ? <Divider /> : null}
                <BasketRow
                  line={l}
                  onEdit={() => setEditKey(lineKey(l))}
                  onRemove={() => update((b) => removeLine(b, lineKey(l)))}
                />
              </Fragment>
            ))}
          </ListCard>
        </View>
      )}

      <FormCard>
        <ScanModeField value={mode} onChange={setMode} />
      </FormCard>

      <QrScanner
        key={session.generation}
        open={scanning}
        onClose={closeScanner}
        context="New sale"
        onScan={session.onScan}
        labels={LABELS}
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

/** One item in the basket. Tapping it changes the price; its cost is there so the price isn't set below it. */
function BasketRow({ line: l, onEdit, onRemove }: { line: Line; onEdit: () => void; onRemove: () => void }) {
  const theme = useTheme();
  const net = lineNet(l);
  const cost = avgCost(l);
  const off = discountText(l.discount?.type ?? null, l.discount?.value ?? null);
  return (
    <View style={styles.row}>
      <Pressable
        onPress={onEdit}
        accessibilityRole="button"
        accessibilityLabel={`Edit price of ${l.item_name}`}
        style={({ pressed }) => [styles.edit, pressed && { backgroundColor: theme.surfaceAlt }]}
      >
        <View style={styles.flex}>
          <AppText variant="bodyStrong" numberOfLines={2}>
            {l.item_name}
          </AppText>
          <AppText variant="caption" color="muted">
            {quantityText(l)}
            {l.unit_price === null ? '' : ` × ${formatMoney(l.unit_price)}`}
            {off ? ` · ${off}` : ''}
          </AppText>
          <AppText variant="caption" color={belowCost(l) ? 'warning' : 'muted'}>
            {cost === null
              ? 'Cost unknown'
              : belowCost(l)
                ? `At or below cost, ${formatMoney(cost)} each`
                : `Cost ${formatMoney(cost)} each`}
          </AppText>
        </View>
        {net === null ? (
          <AppText variant="data" color="warning">
            {l.price_later ? 'Price later' : 'Set price'}
          </AppText>
        ) : (
          <AppText variant="bodyStrong" style={styles.amount}>
            {formatMoney(net)}
          </AppText>
        )}
      </Pressable>
      <Pressable
        onPress={onRemove}
        accessibilityRole="button"
        accessibilityLabel={`Remove ${l.item_name}`}
        style={({ pressed }) => [styles.remove, pressed && styles.pressed]}
      >
        <Icon name="x" size={20} color="muted" />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  actions: { flexDirection: 'row', gap: Spacing.md },
  // The heading brings its own 32 above it; the form's gap would come on top.
  basket: { marginTop: -Spacing.md },
  row: { flexDirection: 'row', alignItems: 'stretch' },
  edit: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.md, padding: Spacing.md, paddingRight: 0 },
  amount: { fontFamily: FontFamily.sansSemiBold },
  remove: { width: 56, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.6 },
});
