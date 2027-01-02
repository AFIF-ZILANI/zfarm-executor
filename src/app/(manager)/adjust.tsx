import { useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { useLocalSearchParams } from 'expo-router';

import { FormCard } from '@/components/ui/form-card';
import { FormScreen } from '@/components/ui/form-screen';
import { ItemPicker } from '@/components/ui/item-picker';
import { HousePicker, usePrefillHouse } from '@/components/ui/house-picker';
import { PickerField } from '@/components/ui/picker-field';
import { NumberField } from '@/components/ui/number-field';
import { TextField } from '@/components/ui/text-field';
import { SegmentedToggle } from '@/components/ui/segmented-toggle';
import { AppText } from '@/components/ui/text';
import { Button } from '@/components/ui/button';
import { StockChange, changeRow } from '@/components/stock-change';
import { Radius, Size, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useSession } from '@/lib/session';
import { ask } from '@/lib/ask';
import { useProblems } from '@/lib/use-problems';
import { useQueuedSubmit } from '@/lib/use-queued-submit';
import { useSave } from '@/lib/use-save';
import { useGetData, type Paginated } from '@/lib/api';
import type { Item, StockByLocation, Warehouse } from '@/lib/types';
import { humanise } from '@/lib/profile-format';
import { formatBalance, formatStock, stockFigure } from '@/lib/stock-summary';

type LocationKind = 'warehouse' | 'house';

/** Procedural and finite, unlike a mortality cause — so a picker, not free
 *  text. docs/layout/19-report-discrepancy.md. */
const REASONS = [
  'Damaged in storage',
  'Expired',
  'Spillage',
  'Theft suspected',
  'Miscount on receipt',
  'Other',
];

/**
 * docs/layout/19-report-discrepancy.md. The server takes quantity_before and
 * quantity_after and derives the delta itself — shown here before submit so
 * the manager sees exactly what they're asserting.
 *
 * "On record" is read-only on purpose: letting a manager hand-edit an
 * obviously-wrong ledger number is the thing this record exists to prevent,
 * and an adjustment with an edited "before" is unauditable.
 */
export default function AdjustScreen() {
  const params = useLocalSearchParams<{ house_id?: string }>();
  const theme = useTheme();
  const { employee } = useSession();
  const submit = useQueuedSubmit();

  const [item, setItem] = useState<Item | null>(null);
  const [kind, setKind] = useState<LocationKind>(params.house_id ? 'house' : 'warehouse');
  const [house, setHouse] = usePrefillHouse(params.house_id);
  const [warehouse, setWarehouse] = useState<Warehouse | null>(null);
  const [counted, setCounted] = useState('');
  const [reason, setReason] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const { saving, run } = useSave();

  const { data: warehouses, isLoading: warehousesLoading, isError: warehousesFailed, refetch: refetchWarehouses } = useGetData<Paginated<Warehouse>>(
    '/warehouses?limit=100',
    ['warehouses'],
  );
  const stockQ = useGetData<StockByLocation[]>('/items/stock-by-location', [
    'items',
    'stock-by-location',
  ]);
  const stock = stockQ.data;
  // Without the ledger "on record" would read 0 and the shortfall would be the whole count.
  const stockFailed = stockQ.isError && !stock;

  const locationId = kind === 'house' ? house?.id : warehouse?.id;
  const onRecord = Number(
    stock?.find(
      (s) =>
        s.item_id === item?.id &&
        s.location_id === locationId &&
        s.location_type === (kind === 'house' ? 'HOUSE' : 'WAREHOUSE'),
    )?.balance ?? 0,
  );

  const countedNum = Number(counted);
  // Feed reads "X Bag Y kg"; the count itself is still typed in the item's base unit.
  const amount = (n: number): string => (item ? formatStock(n, item) : formatBalance(n));
  const hasCount = counted.trim() !== '' && Number.isFinite(countedNum);
  const delta = countedNum - onRecord;
  const noteRequired = reason === 'Other';

  const place = kind === 'house' ? house : warehouse;
  const rows = place
    ? [changeRow({ name: place.name, type: kind === 'house' ? 'HOUSE' : 'WAREHOUSE', now: onRecord, delta, format: amount })]
    : [];
  const { shown, attempt, check, reset } = useProblems({
    item: item ? undefined : 'Pick the item.',
    place: place ? undefined : kind === 'house' ? 'Pick the house.' : 'Pick the warehouse.',
    // A zero delta has nothing to record: InventoryAdjustment can't express "I counted and it matched", and a
    // zero-quantity row would pollute the ledger with entries that mean nothing.
    counted: !hasCount ? 'Enter what you counted.' : delta === 0 ? 'This matches the record, so there is nothing to report.' : undefined,
    reason: reason ? undefined : 'Pick why it is different.',
    note: noteRequired && note.trim() === '' ? 'Write what happened.' : undefined,
  });

  const doSubmit = async () => {
    if (!item || !locationId || !employee || !reason) return;
    await run('Reporting…', 'Reported', () =>
      submit({
        endpoint: '/inventory-adjustments',
        body: {
          item_id: item.id,
          ...(kind === 'house' ? { house_id: locationId } : { warehouse_id: locationId }),
          // Sent as before/after, never as a computed delta — the server
          // derives adjustment_quantity, and two sources of truth for the same
          // arithmetic is one too many.
          quantity_before: onRecord,
          quantity_after: countedNum,
          reason: reason.trim(),
          ...(note.trim() && { note: note.trim() }),
        },
      }),
      // Ready for the next one.
      () => {
        reset();
        setItem(null);
        setCounted('');
        setReason(null);
        setNote('');
      },
    );
  };

  const review = () => {
    if (!check() || !place) return;
    ask(
      `Report ${amount(Math.abs(delta))} ${delta < 0 ? 'short' : 'over'}?`,
      item?.name,
      [
        { text: 'Yes, report it', onPress: () => void doSubmit() },
        { text: 'Go back', style: 'cancel' },
      ],
      <StockChange rows={rows} />,
    );
  };

  return (
    <FormScreen
      title="Report discrepancy"
      hint="The count on the shelf doesn't match the ledger. Say what you counted."
      attempt={attempt}
      dirty={!!item || !!counted || !!note}
      submit={{
        label:
          hasCount && delta !== 0 && item
            ? `Report ${amount(Math.abs(delta))} ${delta < 0 ? 'short' : 'over'}`
            : hasCount && delta === 0
              ? 'Nothing to report'
              : 'Report discrepancy',
        onPress: review,
        // The card says the record didn't load, with a retry.
        disabled: stockFailed,
        saving,
      }}
    >
      <FormCard title="What and where">
        <ItemPicker value={item} onChange={setItem} error={shown.item} />

        <View style={styles.group}>
          <AppText variant="eyebrow" color="muted">
            Where
          </AppText>
          <SegmentedToggle
            options={[
              { value: 'warehouse', label: 'Warehouse' },
              { value: 'house', label: 'House' },
            ]}
            value={kind}
            onChange={setKind}
          />
        </View>

        {kind === 'house' ? (
          <HousePicker value={house} onChange={setHouse} error={shown.place} />
        ) : (
          <PickerField
            label="Warehouse"
            value={warehouse}
            options={warehouses?.results ?? []}
            getKey={(w) => w.id}
            getLabel={(w) => w.name}
            onChange={setWarehouse}
            error={shown.place}
            loading={warehousesLoading}
            onRetry={warehousesFailed && !warehouses ? () => void refetchWarehouses() : undefined}
            emptyLabel="No warehouses."
          />
        )}
      </FormCard>

      <FormCard title="The count">
        {/* Read-only, muted, no border — context rather than input. */}
        <View style={styles.group}>
          <AppText variant="eyebrow" color="muted">
            On record
          </AppText>
          <View style={[styles.readOnly, { backgroundColor: theme.surfaceAlt }]}>
            <AppText variant="figure" color="muted" style={styles.flex}>
              {stockFailed ? '—' : item ? stockFigure(onRecord, item).main : onRecord.toLocaleString()}
            </AppText>
            <AppText variant="body" color="muted">
              {item && !stockFailed ? stockFigure(onRecord, item).sub : ''}
            </AppText>
          </View>
          {stockFailed ? (
            <View style={styles.failed}>
              <AppText variant="caption" color="critical" style={styles.flex}>
                {"Couldn't load the stock on record. Check your connection."}
              </AppText>
              <Button variant="secondary" label="Try again" icon="refresh-cw" onPress={() => void stockQ.refetch()} block={false} />
            </View>
          ) : (
            <AppText variant="caption" color="muted">
              From the ledger
            </AppText>
          )}
        </View>

        <NumberField
          label="Counted"
          value={counted}
          onChangeText={setCounted}
          unit={item?.unit}
          error={shown.counted}
          helper={hasCount && item ? `= ${amount(countedNum)}` : undefined}
        />

        {item && place && hasCount && delta !== 0 ? <StockChange rows={rows} /> : null}
      </FormCard>

      <FormCard title="Why">
        <PickerField
          label="Reason"
          value={reason}
          options={REASONS}
          getKey={(r) => r}
          getLabel={(r) => humanise(r)}
          onChange={setReason}
          error={shown.reason}
          searchable={false}
        />

        <TextField
          label={noteRequired ? 'Note' : 'Note (optional)'}
          value={note}
          onChangeText={setNote}
          error={shown.note}
          multiline
        />
      </FormCard>
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  failed: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  flex: { flex: 1 },
  group: { gap: Spacing.xs },
  readOnly: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: Size.inputNumber,
    paddingHorizontal: Spacing.lg,
    borderRadius: Radius.control,
  },
});
