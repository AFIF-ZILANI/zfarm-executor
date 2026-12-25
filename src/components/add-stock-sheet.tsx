import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { PriceSheet, SheetModal } from '@/components/price-sheet';
import { Button } from '@/components/ui/button';
import { NumberField } from '@/components/ui/number-field';
import { PickerField } from '@/components/ui/picker-field';
import { AppText } from '@/components/ui/text';
import { Spacing } from '@/constants/theme';
import { useGetData, type Paginated } from '@/lib/api';
import type { StockLine } from '@/lib/basket';
import { formatMoney } from '@/lib/format';
import type { CounterStockItem, Warehouse } from '@/lib/types';

type Props = {
  visible: boolean;
  warehouseId: string | null;
  /** True once stock is in the basket: Save takes all of it from one warehouse, so it can't be switched. */
  warehouseLocked: boolean;
  /** The warehouse is chosen once per basket; the screen keeps it. */
  onWarehouse: (id: string) => void;
  onClose: () => void;
  onAdd: (line: Omit<StockLine, 'kind'>) => void;
};

/** Bought stock (feed, husk, ...) added to the basket by hand: warehouse, item, unit, quantity, then its price. */
export function AddStockSheet({ visible, warehouseId, warehouseLocked, onWarehouse, onClose, onAdd }: Props) {
  const [item, setItem] = useState<CounterStockItem | null>(null);
  const [unit, setUnit] = useState<CounterStockItem['units'][number] | null>(null);
  const [quantity, setQuantity] = useState('');
  const [pricing, setPricing] = useState(false);

  const warehouses = useGetData<Paginated<Warehouse>>('/warehouses?limit=100', ['warehouses']);
  const items = useGetData<CounterStockItem[]>(
    `/counter/stock-items?warehouse_id=${warehouseId ?? ''}`,
    ['counter-stock-items', warehouseId],
    { enabled: visible && warehouseId !== null },
  );

  const chosen = unit ?? item?.units[0] ?? null;
  const factor = chosen ? Number(chosen.factor_to_base) : 1;
  const qty = Number(quantity) || 0;
  const max = item ? Number(item.available) / factor : 0;
  const tooMany = item !== null && qty > max;
  const costPerUnit = item?.cost_per_base != null ? Number(item.cost_per_base) * factor : null;

  const reset = () => {
    setItem(null);
    setUnit(null);
    setQuantity('');
    setPricing(false);
  };
  const close = () => {
    reset();
    onClose();
  };

  return (
    <SheetModal visible={visible} onClose={close}>
      {pricing && item && chosen ? (
        <PriceSheet
          title={`${item.name} · ${qty} ${chosen.unit.toLowerCase()}`}
          quantity={qty}
          cost={costPerUnit}
          {...(costPerUnit !== null ? { costNote: `per ${chosen.unit.toLowerCase()}, average of what it cost to buy` } : {})}
          initialPrice={
            item.last_price && item.last_price.unit === chosen.unit ? Number(item.last_price.unit_price) : null
          }
          initialDiscount={null}
          confirmLabel="Add to sale"
          onConfirm={(price, discount) => {
            onAdd({
              item_id: item.item_id,
              item_name: item.name,
              unit: chosen.unit,
              quantity: qty,
              cost_per_unit: costPerUnit,
              unit_price: price,
              discount,
            });
            close();
          }}
          onLater={() => {
            onAdd({
              item_id: item.item_id,
              item_name: item.name,
              unit: chosen.unit,
              quantity: qty,
              cost_per_unit: costPerUnit,
              unit_price: null,
              discount: null,
              price_later: true,
            });
            close();
          }}
        />
      ) : (
        <View style={styles.wrap}>
          <AppText variant="h2">Add stock item</AppText>
          <PickerField<Warehouse>
            label="From warehouse"
            value={warehouses.data?.results.find((w) => w.id === warehouseId) ?? null}
            options={warehouses.data?.results ?? []}
            getKey={(w) => w.id}
            getLabel={(w) => w.name}
            onChange={(w) => {
              onWarehouse(w.id);
              reset();
            }}
            loading={warehouses.isLoading}
            disabled={warehouseLocked}
            {...(warehouseLocked ? { helper: 'Stock is already in this sale from this warehouse.' } : {})}
            {...(warehouses.isError ? { onRetry: () => void warehouses.refetch() } : {})}
          />
          {warehouseId ? (
            <PickerField<CounterStockItem>
              label="Item"
              value={item}
              options={items.data ?? []}
              getKey={(i) => i.item_id}
              getLabel={(i) => i.name}
              getSubLabel={(i) => `${i.available} ${i.base_unit.toLowerCase()} in stock`}
              onChange={(i) => {
                setItem(i);
                setUnit(null);
              }}
              loading={items.isLoading}
              emptyLabel="Nothing in stock here."
              {...(items.isError ? { onRetry: () => void items.refetch() } : {})}
            />
          ) : null}
          {item ? (
            <>
              <PickerField<CounterStockItem['units'][number]>
                label="Unit"
                value={chosen}
                options={item.units}
                getKey={(u) => u.unit}
                getLabel={(u) => u.unit.toLowerCase()}
                onChange={setUnit}
              />
              <NumberField
                label="Quantity"
                value={quantity}
                onChangeText={setQuantity}
                {...(chosen ? { unit: chosen.unit.toLowerCase() } : {})}
                {...(tooMany ? { error: `Only ${Math.floor(max * 100) / 100} ${chosen?.unit.toLowerCase() ?? ''} in stock.` } : {})}
                {...(costPerUnit !== null ? { helper: `Cost ${formatMoney(costPerUnit)} per ${chosen?.unit.toLowerCase() ?? ''}` } : {})}
              />
            </>
          ) : null}
          <Button label="Set price" onPress={() => setPricing(true)} disabled={!item || qty <= 0 || tooMany} />
          <Button variant="ghost" label="Cancel" onPress={close} block />
        </View>
      )}
    </SheetModal>
  );
}

const styles = StyleSheet.create({ wrap: { gap: Spacing.md } });
