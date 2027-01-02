import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';

import { StockChange, changeRow } from '@/components/stock-change';
import { Button } from '@/components/ui/button';
import { FormCard } from '@/components/ui/form-card';
import { FormScreen } from '@/components/ui/form-screen';
import { useHouseOptions } from '@/components/ui/house-picker';
import { ItemPicker } from '@/components/ui/item-picker';
import { PickerField } from '@/components/ui/picker-field';
import { NumberField } from '@/components/ui/number-field';
import { TextField } from '@/components/ui/text-field';
import { PillSelect } from '@/components/ui/pill-select';
import { AppText } from '@/components/ui/text';
import { Spacing } from '@/constants/theme';
import { ask } from '@/lib/ask';
import { isTooMuch, moveProblems, placeKey, route, type Place } from '@/lib/move-stock';
import { useProblems } from '@/lib/use-problems';
import { useQueuedSubmit } from '@/lib/use-queued-submit';
import { useSave } from '@/lib/use-save';
import { useGetData, type Paginated } from '@/lib/api';
import { allOf, bagSize, formatBalance, formatStock, usableUnits, type StockRow } from '@/lib/stock-summary';
import type { Item, Warehouse } from '@/lib/types';

/**
 * Uncoded stock (feed, husk, supplies) moved by quantity: warehouse -> house, house -> house,
 * or back to the warehouse. One POST /stock-transfers, which writes the OUT/IN ledger pair.
 * Coded units move by scan instead (scan/allocate.tsx).
 *
 * Reads top to bottom as the question a worker has: what, from where, to where, how much, and what that leaves in
 * both places. The Move button is never dead: tapping it early marks each missing field in its own place.
 *
 * Quantity can be typed in any usable unit (bags, not just kg); the server converts it to Item.unit.
 * Stock checks run in the base unit, so "3 bags" is compared as 150 kg.
 */
export default function MoveStockScreen() {
  const params = useLocalSearchParams<{ house_id?: string }>();
  const submit = useQueuedSubmit();

  const [item, setItem] = useState<Item | null>(null);
  const [from, setFrom] = useState<Place | null>(null);
  const [to, setTo] = useState<Place | null>(null);
  const [quantity, setQuantity] = useState('');
  const [unitCode, setUnitCode] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const { saving, run } = useSave();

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

  const balanceAt = (p: Place) =>
    item
      ? (stockRows.data ?? [])
          .filter((r) => r.item_id === item.id && r.location_type === p.type && r.location_id === p.id)
          .reduce((sum, r) => sum + (Number(r.balance) || 0), 0)
      : null;

  const { sources, targets, source, dest } = route({
    places,
    from,
    to,
    house: places.find((p) => p.type === 'HOUSE' && p.id === params.house_id) ?? null,
    balanceAt,
  });

  const units = item ? usableUnits(item) : [];
  // Nothing (or a unit of the previous item) picked: feed moves by the bag, so start on Bag, else the base
  // unit. Same rule as Use supplies.
  const unit = units.find((u) => u.unit === unitCode) ?? units.find((u) => u.unit === 'BAG') ?? units[0] ?? null;
  const factor = unit?.factor ?? 1;
  const stock = (n: number): string => (item ? formatStock(n, item) : formatBalance(n));

  const onHand = source ? balanceAt(source) : null;
  const baseQty = (Number(quantity) || 0) * factor;
  const tooMuch = isTooMuch(baseQty, onHand);
  const problems = moveProblems({
    item: !!item,
    source,
    dest,
    quantity: baseQty,
    onHand,
    onHandText: stock(onHand ?? 0),
  });
  const { shown, attempt, check, reset } = useProblems(problems);
  // Missing fields wait for a tap on Move; too much is said while typing.
  const quantityError = shown.quantity ?? (tooMuch ? problems.quantity : undefined);

  // The amount in the words it was entered in; feed always reads in bags.
  const amount = item && bagSize(item) > 0 ? stock(baseQty) : `${formatBalance(Number(quantity) || 0)} ${unit?.name ?? ''}`.trim();
  /** Both places, with `moved` (in the base unit) gone from one to the other. */
  const changes = (moved: number | null) =>
    item && source && dest
      ? [
          changeRow({ ...source, now: balanceAt(source) ?? 0, delta: moved && -moved, format: stock }),
          changeRow({ ...dest, now: balanceAt(dest) ?? 0, delta: moved, format: stock }),
        ]
      : null;
  const rows = changes(baseQty > 0 && !tooMuch ? baseQty : null);

  const move = async (entered: string, unitUsed: string) => {
    if (!item || !source || !dest) return;
    await run('Moving…', 'Moved', () =>
      submit({
        endpoint: '/stock-transfers',
        body: {
          item_id: item.id,
          from_location_type: source.type,
          from_location_id: source.id,
          to_location_type: dest.type,
          to_location_id: dest.id,
          quantity: Number(entered),
          unit: unitUsed,
          ...(note.trim() && { note: note.trim() }),
        },
      }),
      // Ready for the next one.
      () => {
        reset();
        setItem(null);
        setUnitCode(null);
        setQuantity('');
        setNote('');
      },
    );
  };

  const confirm = (what: string, entered: string, unitUsed: string, base: number) =>
    ask(
      `Move ${what}?`,
      item?.name,
      [
        { text: 'Yes, move it', onPress: () => void move(entered, unitUsed) },
        { text: 'Go back', style: 'cancel' },
      ],
      <StockChange rows={changes(base) ?? []} />,
    );

  const review = () => {
    if (check() && unit) confirm(amount, quantity, unit.unit, baseQty);
  };

  // One tap for a whole load: fills in everything the place has and goes straight on to the question.
  const moveAll = () => {
    if (!onHand || !item || !unit) return;
    const all = allOf(onHand, item, unit);
    setUnitCode(all.unit);
    setQuantity(all.quantity);
    if (dest) confirm(stock(onHand), all.quantity, all.unit, onHand);
    else check();
  };

  const placeField = (
    label: string,
    value: Place | null,
    options: Place[],
    onChange: (p: Place) => void,
    error?: string,
    helper?: string,
  ) => (
    <PickerField
      label={label}
      value={value}
      options={options}
      getKey={placeKey}
      getLabel={(p) => p.name}
      getSubLabel={(p) => {
        const b = balanceAt(p);
        return b === null ? (p.type === 'WAREHOUSE' ? 'Warehouse' : 'House') : stock(b);
      }}
      onChange={onChange}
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
      helper={helper}
      emptyLabel="No warehouses or houses."
    />
  );

  return (
    <FormScreen
      title="Move supplies"
      dirty={!!item || !!quantity || !!note}
      attempt={attempt}
      submit={{ label: baseQty > 0 && item ? `Move ${amount}` : 'Move', onPress: review, saving }}
    >
      <FormCard>
        <ItemPicker
          label="What are you moving?"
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
          error={shown.item}
        />
        {placeField(
          'From',
          source,
          sources,
          setFrom,
          shown.from,
          onHand === null ? undefined : `${stock(onHand)} there now`,
        )}
        {placeField('To', dest, targets, setTo, shown.to)}
      </FormCard>

      <FormCard title="How much?">
        {units.length > 1 ? (
          <View style={styles.group}>
            <AppText variant="eyebrow" color="muted">
              Unit
            </AppText>
            <PillSelect
              options={units.map((u) => ({
                value: u.unit,
                label: u.factor === 1 ? u.name : `${u.name} (${formatBalance(u.factor)} ${item?.unit.toLowerCase()})`,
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
          steppers
          error={quantityError}
        />
        {onHand ? <Button label={`Move all ${stock(onHand)}`} variant="secondary" onPress={moveAll} block /> : null}
      </FormCard>

      {rows ? (
        <FormCard title="What will change">
          <StockChange rows={rows} />
        </FormCard>
      ) : null}

      <FormCard>
        <TextField label="Note (optional)" value={note} onChangeText={setNote} multiline />
      </FormCard>

    </FormScreen>
  );
}

const styles = StyleSheet.create({
  group: { gap: Spacing.sm },
});
