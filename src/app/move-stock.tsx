import { useState } from 'react';
import { Alert, View, StyleSheet } from 'react-native';
import { useLocalSearchParams } from 'expo-router';

import { FormCard } from '@/components/ui/form-card';
import { FormScreen } from '@/components/ui/form-screen';
import { useHouseOptions } from '@/components/ui/house-picker';
import { ItemPicker } from '@/components/ui/item-picker';
import { PickerField } from '@/components/ui/picker-field';
import { NumberField } from '@/components/ui/number-field';
import { TextField } from '@/components/ui/text-field';
import { PillSelect } from '@/components/ui/pill-select';
import { AppText } from '@/components/ui/text';
import { Icon } from '@/components/ui/icon';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useQueuedSubmit } from '@/lib/use-queued-submit';
import { useGetData, type Paginated } from '@/lib/api';
import { bagSize, formatBalance, formatStock, usableUnits, type StockRow } from '@/lib/stock-summary';
import { humanise } from '@/lib/profile-format';
import type { Item, Warehouse } from '@/lib/types';
import { goBack } from '@/lib/nav';

type Place = { type: 'WAREHOUSE' | 'HOUSE'; id: string; name: string };

const placeKey = (p: Place) => `${p.type}:${p.id}`;

/**
 * Uncoded stock (feed, husk, supplies) moved by quantity: warehouse -> house, house -> house,
 * or back to the warehouse. One POST /stock-transfers, which writes the OUT/IN ledger pair.
 * Coded units move by scan instead (scan/allocate.tsx). Opened from a house, the house is the
 * source and the warehouse the destination, since that is the return this screen exists for.
 *
 * Quantity can be typed in any usable unit (bags, not just kg); the server converts it to Item.unit.
 * Stock checks run in the base unit, so "3 bags" is compared as 150 kg.
 */
export default function MoveStockScreen() {
  const params = useLocalSearchParams<{ house_id?: string }>();
  const theme = useTheme();
  const submit = useQueuedSubmit();

  const [item, setItem] = useState<Item | null>(null);
  const [from, setFrom] = useState<Place | null>(null);
  const [to, setTo] = useState<Place | null>(null);
  const [touched, setTouched] = useState(false);
  const [quantity, setQuantity] = useState('');
  const [unitCode, setUnitCode] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const warehouses = useGetData<Paginated<Warehouse>>('/warehouses?limit=100', ['warehouses']);
  const houses = useHouseOptions();
  const stockRows = useGetData<StockRow[]>('/items/stock-by-location', ['items', 'stock-by-location']);

  // Only what can actually be moved: items holding stock somewhere. Chicks are birds, moved with Move birds.
  const inStock = new Set(
    (stockRows.data ?? []).filter((r) => (Number(r.balance) || 0) > 0).map((r) => r.item_id),
  );

  const places: Place[] = [
    ...(warehouses.data?.results ?? []).map((w) => ({ type: 'WAREHOUSE' as const, id: w.id, name: w.name })),
    ...(houses.data?.results ?? []).map((h) => ({ type: 'HOUSE' as const, id: h.id, name: h.name })),
  ];
  const firstWarehouse = places.find((p) => p.type === 'WAREHOUSE') ?? null;
  const prefillHouse = places.find((p) => p.type === 'HOUSE' && p.id === params.house_id) ?? null;
  // Derived until the person picks, same as usePrefillHouse.
  const source = touched ? from : (prefillHouse ?? firstWarehouse);
  const dest = touched ? to : prefillHouse ? firstWarehouse : null;

  const balanceAt = (p: Place) =>
    item
      ? (stockRows.data ?? [])
          .filter((r) => r.item_id === item.id && r.location_type === p.type && r.location_id === p.id)
          .reduce((sum, r) => sum + (Number(r.balance) || 0), 0)
      : null;

  const units = item ? usableUnits(item) : [];
  // Nothing (or a unit of the previous item) picked: feed moves by the bag, so start on Bag, else the base
  // unit. Same rule as Use supplies.
  const unit = units.find((u) => u.unit === unitCode) ?? units.find((u) => u.unit === 'BAG') ?? units[0] ?? null;
  const unitText = (code: string | undefined) => (code ? humanise(code).toLowerCase() : '');
  const baseText = unitText(item?.unit);
  // Feed (anything kept in bags) reads "X Bag Y kg"; everything else as a number and its unit.
  const bagged = !!item && bagSize(item) > 0;
  const stock = (n: number): string => (item ? formatStock(n, item) : `${formatBalance(n)} ${baseText}`);

  const onHand = source ? balanceAt(source) : null;
  const quantityNum = Number(quantity);
  const baseQty = quantityNum * (unit?.factor ?? 1);
  const samePlace = !!source && !!dest && placeKey(source) === placeKey(dest);
  const bothWarehouses = source?.type === 'WAREHOUSE' && dest?.type === 'WAREHOUSE';
  // The server refuses more than the source holds, so catch it here rather than as a failed sync.
  const overStock = onHand !== null && baseQty > onHand;
  const isValid = !!item && !!source && !!dest && !samePlace && !bothWarehouses && quantityNum > 0 && !overStock;

  const pick = (which: 'from' | 'to', p: Place) => {
    // The first pick freezes the other side at whatever was prefilled.
    if (!touched) {
      setFrom(source);
      setTo(dest);
      setTouched(true);
    }
    if (which === 'from') setFrom(p);
    else setTo(p);
  };

  const doSubmit = async () => {
    if (!item || !source || !dest) return;
    setSubmitting(true);
    try {
      const queued = await submit({
        endpoint: '/stock-transfers',
        body: {
          item_id: item.id,
          from_location_type: source.type,
          from_location_id: source.id,
          to_location_type: dest.type,
          to_location_id: dest.id,
          quantity: quantityNum,
          unit: unit?.unit ?? item.unit,
          ...(note.trim() && { note: note.trim() }),
        },
      });
      if (queued) goBack();
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = () => {
    const left = onHand !== null ? stock(onHand - baseQty) : null;
    const converted = !bagged && unit && unit.factor !== 1 ? ` (${stock(baseQty)})` : '';
    Alert.alert(
      `Move ${bagged ? stock(baseQty) : `${quantity} ${unit?.name.toLowerCase() ?? ''}`} ${item?.name.toLowerCase()}?`,
      `${source?.name} → ${dest?.name}${converted}.${left !== null ? ` ${source?.name} keeps ${left}.` : ''} A mistake needs a second move back.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Move', onPress: doSubmit },
      ],
    );
  };

  const placeField = (label: string, value: Place | null, which: 'from' | 'to', error?: string) => (
    <PickerField
      label={label}
      value={value}
      options={places}
      getKey={placeKey}
      getLabel={(p) => p.name}
      getSubLabel={(p) => {
        const b = balanceAt(p);
        const kind = p.type === 'WAREHOUSE' ? 'Warehouse' : 'House';
        return b === null ? kind : `${kind} · ${stock(b)}`;
      }}
      onChange={(p) => pick(which, p)}
      loading={warehouses.isLoading || houses.isLoading}
      onRetry={
        (warehouses.isError && !warehouses.data) || (houses.isError && !houses.data)
          ? () => {
              void warehouses.refetch();
              void houses.refetch();
            }
          : undefined
      }
      error={error}
      emptyLabel="No warehouses or houses."
    />
  );

  return (
    <FormScreen
      title="Move supplies"
      hint="Feed, husk and other uncoded stock, by quantity. Returns to the warehouse too."
      dirty={!!item || !!quantity || !!note}
      submit={{
        // The amount as typed, in the unit picked, no item name: "Move 3 Bag", "Move 20 Kg".
        label: quantityNum > 0 && item ? `Move ${quantity} ${unit?.name ?? ''}`.trim() : 'Move supplies',
        onPress: handleSubmit,
        disabled: !isValid,
        reason: !item
          ? 'Pick an item.'
          : !source || !dest
            ? 'Pick where it moves from and to.'
            : samePlace || bothWarehouses
              ? 'Pick a different place to move to.'
              : !(quantityNum > 0)
                ? 'Enter the quantity.'
                : overStock
                  ? `${source.name} doesn't have that much.`
                  : undefined,
        loading: submitting,
      }}
    >
      <FormCard title="What">
        <ItemPicker
          value={item}
          onChange={(i) => {
            setItem(i);
            setUnitCode(null);
          }}
          unitTracked={false}
          filter={(i) => i.category !== 'CHICKS' && inStock.has(i.id)}
          filterLoading={stockRows.isLoading}
          onFilterRetry={stockRows.isError && !stockRows.data ? () => void stockRows.refetch() : undefined}
          emptyLabel="Nothing in stock to move."
        />
      </FormCard>

      <FormCard title="From">{placeField('From', source, 'from')}</FormCard>

      <View style={styles.arrow}>
        <View style={[styles.arrowDot, { backgroundColor: theme.surfaceAlt }]}>
          <Icon name="arrow-down" size={20} color="muted" />
        </View>
      </View>

      <FormCard title="To, how much">
        {placeField(
          'To',
          dest,
          'to',
          samePlace
            ? 'Pick a different place from the source.'
            : bothWarehouses
              ? "Warehouse-to-warehouse moves aren't supported."
              : undefined,
        )}

        {units.length > 1 ? (
          <View style={styles.group}>
            <AppText variant="eyebrow" color="muted">
              Unit
            </AppText>
            <PillSelect
              options={units.map((u) => ({
                value: u.unit,
                label: u.factor === 1 ? u.name : `${u.name} · ${formatBalance(u.factor)} ${baseText}`,
              }))}
              value={unit?.unit ?? null}
              onChange={setUnitCode}
            />
          </View>
        ) : null}

        <NumberField
          label="Quantity"
          value={quantity}
          onChangeText={setQuantity}
          unit={unit?.name}
          warn={overStock}
          helper={
            onHand === null || !source
              ? undefined
              : overStock
                ? `${source.name} only has ${stock(onHand)}.`
                : (bagged || (unit && unit.factor !== 1)) && quantityNum > 0
                  ? `= ${stock(baseQty)} · ${stock(onHand)} at ${source.name}`
                  : `${stock(onHand)} at ${source.name}`
          }
          helperColor={overStock ? 'critical' : 'muted'}
        />

        <TextField label="Note (optional)" value={note} onChangeText={setNote} multiline />
      </FormCard>
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  group: { gap: Spacing.sm },
  arrow: { alignItems: 'center', marginVertical: -Spacing.xs },
  arrowDot: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
});
