import { useState } from 'react';
import { View, StyleSheet } from 'react-native';

import { FormCard } from '@/components/ui/form-card';
import { FormScreen } from '@/components/ui/form-screen';
import { BatchPicker } from '@/components/ui/batch-picker';
import { HousePicker } from '@/components/ui/house-picker';
import { PickerField } from '@/components/ui/picker-field';
import { NumberField } from '@/components/ui/number-field';
import { SegmentedToggle } from '@/components/ui/segmented-toggle';
import { AppText } from '@/components/ui/text';
import { useResolvedBatch } from '@/components/ui/batch-resolver';
import { Button } from '@/components/ui/button';
import { StockChange, changeRow } from '@/components/stock-change';
import { Spacing } from '@/constants/theme';
import { useSession } from '@/lib/session';
import { useQueuedSubmit } from '@/lib/use-queued-submit';
import { useSave } from '@/lib/use-save';
import { useGetData, type Paginated } from '@/lib/api';
import type { Batch, BatchHouseBalance, House } from '@/lib/types';
import { ask } from '@/lib/ask';
import { useProblems } from '@/lib/use-problems';

type Reason = 'TRANSFER' | 'ADJUSTMENT';

const birds = (n: number) => `${n.toLocaleString()} ${n === 1 ? 'bird' : 'birds'}`;

/**
 * docs/layout/16-house-transfer.md. This write decrements/increments
 * BatchHouseBalance inside a transaction — a wrong quantity quietly corrupts
 * every downstream count, so the source house's live count sits beside the
 * field and the resulting balance is restated in the confirm.
 *
 * ponytail: an over-count warns and confirms rather than hard-blocking. The
 * blueprint argued for a block, but the app's own rule is that a real event
 * must always be recordable, and a manager correcting an under-recorded count
 * legitimately needs to exceed the stored balance. Revisit if counts drift.
 *
 * INITIAL is set by BatchService.create and is not client-choosable, so it
 * never appears in the reason toggle.
 */
export default function TransferScreen() {
  const { employee } = useSession();
  const submit = useQueuedSubmit();

  const [batch, setBatch] = useState<Batch | null>(null);
  const [fromBalance, setFromBalance] = useState<BatchHouseBalance | null>(null);
  const [toHouse, setToHouse] = useState<House | null>(null);
  const [quantity, setQuantity] = useState('');
  const [reason, setReason] = useState<Reason>('TRANSFER');
  const { saving, run } = useSave();

  const { data: balances, isLoading: balancesLoading, isError: balancesFailed, refetch: refetchBalances } = useGetData<Paginated<BatchHouseBalance>>(
    batch ? `/batch-house-balances?batch_id=${batch.id}&limit=100` : '',
    ['batch-house-balances', 'by-batch', batch?.id ?? 'none'],
    { enabled: !!batch },
  );

  const occupiedHouses = (balances?.results ?? []).filter((b) => b.quantity > 0);
  const quantityNum = Number(quantity);
  // Moving birds to the house they are already in changes nothing, and would still be recorded as a move.
  const sameHouse = !!fromBalance && !!toHouse && fromBalance.house_id === toHouse.id;
  const overCount = !!fromBalance && quantityNum > fromBalance.quantity;
  // What the other house holds now, for the before and after. Null until it is known: "0 birds" would be a claim.
  const target = useResolvedBatch(toHouse?.id);
  const targetNow = target.isLoading || target.failed ? null : (target.balance?.quantity ?? 0);

  const sameHouseError = 'Pick a different house from the one the birds are in.';
  const { shown, attempt, check, reset } = useProblems({
    batch: batch ? undefined : 'Pick the batch.',
    from: fromBalance ? undefined : 'Pick where the birds are now.',
    to: !toHouse ? 'Pick where the birds go.' : sameHouse ? sameHouseError : undefined,
    quantity: quantityNum > 0 && Number.isInteger(quantityNum) ? undefined : 'Enter how many birds to move.',
  });

  const changes = (moved: number | null) =>
    fromBalance && toHouse && !sameHouse
      ? [
          changeRow({ name: fromBalance.house?.name ?? '', type: 'HOUSE', now: fromBalance.quantity, delta: moved && -moved, format: birds }),
          ...(targetNow === null
            ? []
            : [changeRow({ name: toHouse.name, type: 'HOUSE', now: targetNow, delta: moved, format: birds })]),
        ]
      : null;
  const rows = changes(quantityNum > 0 ? quantityNum : null);

  const doSubmit = async (moved: number) => {
    if (!batch || !fromBalance || !toHouse || !employee) return;
    const correcting = reason === 'ADJUSTMENT';
    await run(correcting ? 'Recording…' : 'Moving…', correcting ? 'Recorded' : 'Moved', () =>
      submit({
        endpoint: '/batch-house-allocations',
        body: {
          batch_id: batch.id,
          from_house_id: fromBalance.house_id,
          to_house_id: toHouse.id,
          quantity: moved,
          reason,
        },
      }),
      // Ready for the next one.
      () => {
        reset();
        // Its count is from before this move, so it is picked again.
        setFromBalance(null);
        setToHouse(null);
        setQuantity('');
      },
    );
  };

  const confirm = (moved: number) => {
    const over = !!fromBalance && moved > fromBalance.quantity;
    ask(
      `Move ${birds(moved)}?`,
      over ? `Only ${birds(fromBalance.quantity)} are recorded in ${fromBalance.house?.name}. Check the count first.` : `Batch ${batch?.batch_code}`,
      [
        { text: 'Yes, move them', style: over ? 'destructive' : 'default', onPress: () => void doSubmit(moved) },
        { text: 'Go back', style: 'cancel' },
      ],
      <StockChange rows={changes(moved) ?? []} />,
    );
  };

  const moveAll = () => {
    if (!fromBalance) return;
    setQuantity(String(fromBalance.quantity));
    if (toHouse && !sameHouse) confirm(fromBalance.quantity);
    else check();
  };

  return (
    <FormScreen
      title="Move birds"
      attempt={attempt}
      dirty={!!fromBalance || !!toHouse || !!quantity}
      submit={{
        label:
          quantityNum > 0 ? `Move ${birds(quantityNum)}` : reason === 'TRANSFER' ? 'Move birds' : 'Record correction',
        onPress: () => {
          if (check()) confirm(quantityNum);
        },
        saving,
      }}
    >
      <View style={styles.group}>
        <AppText variant="eyebrow" color="muted">
          Reason
        </AppText>
        <SegmentedToggle
          height={48}
          options={[
            { value: 'TRANSFER', label: 'Transfer' },
            { value: 'ADJUSTMENT', label: 'Correction' },
          ]}
          value={reason}
          onChange={setReason}
        />
      </View>

      <FormCard>
        <BatchPicker
          value={batch}
          error={shown.batch}
          onChange={(b) => {
            setBatch(b);
            // The house list below is scoped to houses this batch occupies.
            setFromBalance(null);
          }}
        />

        <PickerField
          label="From"
          value={fromBalance}
          options={occupiedHouses}
          getKey={(b) => b.house_id}
          getLabel={(b) => b.house?.name ?? b.house_id}
          getSubLabel={(b) => birds(b.quantity)}
          onChange={setFromBalance}
          error={shown.from}
          helper={fromBalance ? `${birds(fromBalance.quantity)} there now` : undefined}
          loading={balancesLoading}
          onRetry={balancesFailed && !balances ? () => void refetchBalances() : undefined}
          emptyLabel={batch ? 'This batch has no birds in any house.' : 'Pick a batch first.'}
        />
        <HousePicker
          value={toHouse}
          onChange={setToHouse}
          label="To"
          error={shown.to ?? (sameHouse ? sameHouseError : undefined)}
        />
      </FormCard>

      <FormCard title="How many?">
        <NumberField
          label="Quantity"
          value={quantity}
          onChangeText={setQuantity}
          unit="birds"
          allowDecimal={false}
          steppers
          error={shown.quantity}
          warn={overCount}
          helper={overCount ? `Only ${birds(fromBalance.quantity)} are recorded there. Check the count.` : undefined}
          helperColor="warning"
        />
        {fromBalance ? (
          <Button label={`Move all ${birds(fromBalance.quantity)}`} variant="secondary" onPress={moveAll} block />
        ) : null}
      </FormCard>

      {rows ? (
        <FormCard title="What will change">
          <StockChange rows={rows} />
        </FormCard>
      ) : null}
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  group: { gap: Spacing.sm },
});
