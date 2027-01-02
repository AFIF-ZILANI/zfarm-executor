import { useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { useLocalSearchParams } from 'expo-router';

import { FormCard } from '@/components/ui/form-card';
import { FormScreen } from '@/components/ui/form-screen';
import { HousePicker, usePrefillHouse } from '@/components/ui/house-picker';
import { BatchResolver, useResolvedBatch } from '@/components/ui/batch-resolver';
import { PickerField } from '@/components/ui/picker-field';
import { useHouseSupplies } from '@/components/house-stock';
import { StockChange, changeRow } from '@/components/stock-change';
import { Button } from '@/components/ui/button';
import { NumberField } from '@/components/ui/number-field';
import { PillSelect } from '@/components/ui/pill-select';
import { TextField } from '@/components/ui/text-field';
import { AppText } from '@/components/ui/text';
import { Spacing } from '@/constants/theme';
import { useSession } from '@/lib/session';
import { ask } from '@/lib/ask';
import { isTooMuch } from '@/lib/move-stock';
import { useProblems } from '@/lib/use-problems';
import { useQueuedSubmit } from '@/lib/use-queued-submit';
import { useSave } from '@/lib/use-save';
import { allOf, bagSize, formatBalance, formatStock, usableUnits } from '@/lib/stock-summary';
import type { HouseSupply } from '@/lib/house-stock';
import { humanise } from '@/lib/profile-format';

/**
 * "Use supplies": feed, husk and any other item without QR codes, used up in a house. One POST /consumptions
 * without stock_unit_id (the aggregate branch of ConsumptionService); coded items are used by scan instead
 * (scan/consume.tsx). Quantity can be typed in any usable unit (bags, not just kg); the server converts it
 * to Item.unit, and the house can only use what was moved into it, so that is checked here in the base unit.
 */
export default function UseSuppliesScreen() {
  const params = useLocalSearchParams<{ house_id?: string; item_id?: string; task_id?: string }>();
  const { employee } = useSession();
  const submit = useQueuedSubmit();

  const [house, setHouse] = usePrefillHouse(params.house_id);
  const [picked, setPicked] = useState<{ houseId: string; itemId: string } | null>(null);
  const [unitCode, setUnitCode] = useState<string | null>(null);
  const [quantity, setQuantity] = useState('');
  const [note, setNote] = useState('');
  // Starts on the farm's birds every time: the wrong one would skew a batch's feed or hide it.
  const [usedFor, setUsedFor] = useState<'farm' | 'home'>('farm');
  const forHome = usedFor === 'home';
  const { saving, run } = useSave();

  const { balance } = useResolvedBatch(house?.id);
  // Only what this house holds: items without codes, moved in, not chicks. Same queries as the house page.
  const houseStock = useHouseSupplies(house?.id ?? '');
  const supplies = house ? (houseStock.supplies ?? []) : [];
  // Opened from a house's supplies list the item comes pre-chosen. A pick made for another house is dropped.
  const wantedId = picked && picked.houseId === house?.id ? picked.itemId : params.item_id;
  const supply: HouseSupply | null = supplies.find((s) => s.item.id === wantedId) ?? null;
  const item = supply?.item ?? null;

  const units = item ? usableUnits(item) : [];
  // Nothing (or a unit of the previous item) picked: feed is used by the bag, so start on Bag, else the base unit.
  const unit = units.find((u) => u.unit === unitCode) ?? units.find((u) => u.unit === 'BAG') ?? units[0] ?? null;
  const unitText = (code: string | undefined) => (code ? humanise(code).toLowerCase() : '');
  const baseText = unitText(item?.unit);
  const stock = (n: number): string => (item ? formatStock(n, item) : `${formatBalance(n)} ${baseText}`);

  const onHand = supply?.balance ?? null;
  const quantityNum = Number(quantity);
  const baseQty = quantityNum * (unit?.factor ?? 1);
  const tooMuch = isTooMuch(baseQty, onHand);
  const { shown, attempt, check, reset } = useProblems({
    house: house ? undefined : 'Pick the house.',
    item: item ? undefined : 'Pick what was used.',
    quantity: !(baseQty > 0) ? 'Enter how much was used.' : tooMuch ? `This house only has ${stock(onHand ?? 0)}.` : undefined,
  });
  const quantityError = shown.quantity ?? (tooMuch ? `This house only has ${stock(onHand ?? 0)}.` : undefined);

  // The amount in the words it was entered in; feed always reads in bags.
  const amount = item && bagSize(item) > 0 ? stock(baseQty) : `${formatBalance(quantityNum)} ${unit?.name ?? ''}`.trim();
  /** The house, with `used` (in the base unit) gone from it. */
  const changes = (used: number | null) =>
    house && onHand !== null
      ? [changeRow({ name: house.name, type: 'HOUSE', now: onHand, delta: used && -used, format: stock })]
      : null;
  const rows = changes(baseQty > 0 && !tooMuch ? baseQty : null);

  const send = async (entered: string, unitUsed: string) => {
    if (!house || !item || !employee) return;
    await run('Saving…', 'Saved', () =>
      submit({
        endpoint: '/consumptions',
        body: {
          house_id: house.id,
          item_id: item.id,
          quantity: Number(entered),
          unit: unitUsed,
          date: new Date().toISOString(),
          // Home animals' feed belongs to no batch, even with birds in the house.
          ...(forHome ? { for_home: true } : balance && { batch_id: balance.batch_id }),
          ...(note.trim() && { note: note.trim() }),
        },
        taskId: params.task_id,
      }),
      // Ready for the next one. A task is one record, so its form closes instead.
      params.task_id
        ? undefined
        : () => {
            reset();
            setPicked(null);
            setUnitCode(null);
            setQuantity('');
            setNote('');
            setUsedFor('farm');
          },
    );
  };

  const confirm = (what: string, entered: string, unitUsed: string, base: number) =>
    ask(
      `Use ${what}${forHome ? ' for home animals' : ''}?`,
      item?.name,
      [
        { text: 'Yes, it was used', onPress: () => void send(entered, unitUsed) },
        { text: 'Go back', style: 'cancel' },
      ],
      <StockChange rows={changes(base) ?? []} />,
    );

  const review = () => {
    if (check() && unit) confirm(amount, quantity, unit.unit, baseQty);
  };

  // One tap when the house used up everything it had.
  const useAll = () => {
    if (!onHand || !item || !unit) return;
    const all = allOf(onHand, item, unit);
    setUnitCode(all.unit);
    setQuantity(all.quantity);
    confirm(stock(onHand), all.quantity, all.unit, onHand);
  };

  return (
    <FormScreen
      title="Use supplies"
      attempt={attempt}
      dirty={!!picked || !!quantity || !!note || forHome}
      submit={{
        label: quantityNum > 0 && item ? `Use ${amount}` : 'Use supplies',
        onPress: review,
        saving,
      }}
    >
      <FormCard>
        <HousePicker value={house} onChange={setHouse} error={shown.house} />
        <View style={styles.group}>
          <AppText variant="eyebrow" color="muted">
            Used for
          </AppText>
          <PillSelect
            options={[
              { value: 'farm', label: 'Farm birds' },
              { value: 'home', label: 'Home animals' },
            ]}
            value={usedFor}
            onChange={setUsedFor}
            columns={2}
          />
        </View>
        {forHome ? (
          <AppText variant="caption" color="muted">
            Taken from this house, but not counted for its batch.
          </AppText>
        ) : (
          <BatchResolver houseId={house?.id} />
        )}
      </FormCard>

      <FormCard title="What was used">
        <PickerField
          label="Item"
          value={supply}
          options={supplies}
          getKey={(s) => s.item.id}
          getLabel={(s) => s.item.name}
          getSubLabel={(s) => formatStock(s.balance, s.item)}
          onChange={(s) => {
            if (!house) return;
            setPicked({ houseId: house.id, itemId: s.item.id });
            setUnitCode(null);
          }}
          error={shown.item}
          disabled={!house}
          loading={!!house && houseStock.isPending}
          onRetry={house && houseStock.isError ? () => void houseStock.refetch() : undefined}
          placeholder={house ? 'Choose what was used' : 'Pick the house first'}
          emptyLabel="Nothing without a QR code is in this house. Move supplies in first."
        />

        {units.length > 1 ? (
          <View style={styles.group}>
            <AppText variant="eyebrow" color="muted">
              Unit
            </AppText>
            <PillSelect
              options={units.map((u) => ({
                value: u.unit,
                label: u.factor === 1 ? u.name : `${u.name} (${formatBalance(u.factor)} ${baseText})`,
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
          autoFocus={!!params.house_id && !!params.item_id}
          error={quantityError}
        />
        {onHand ? <Button label={`Use all ${stock(onHand)}`} variant="secondary" onPress={useAll} block /> : null}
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
