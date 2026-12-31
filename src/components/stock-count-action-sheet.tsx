import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import * as Crypto from 'expo-crypto';

import { SheetModal } from '@/components/price-sheet';
import { Button } from '@/components/ui/button';
import { HousePicker } from '@/components/ui/house-picker';
import { PillSelect } from '@/components/ui/pill-select';
import { Skeleton } from '@/components/ui/skeleton';
import { AppText } from '@/components/ui/text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { ApiError, apiFetch, useGetData } from '@/lib/api';
import {
  BULK_ACTION,
  BULK_CHUNK,
  canConsume,
  consumeBlockReason,
  daysAgo,
  farmDateParam,
  farmDayLabel,
  settle,
  type ActionResult,
  type BulkUnitResult,
  type CountAction,
  type CountBatch,
  type CountUnit,
} from '@/lib/stock-count';
import type { House } from '@/lib/types';

export type { ActionResult };

type Props = {
  units: CountUnit[];
  /** The counted place. A unit missing from a house can be returned; one missing from a warehouse can't. */
  location: { type: 'WAREHOUSE' | 'HOUSE'; house: House | null };
  onClose: () => void;
  onDone: (results: Map<string, ActionResult>) => void;
};

const DAY_CHOICES = [0, 1, 2, 3, 4, 5, 6];
const dayLabel = (n: number) => (n === 0 ? 'Today' : n === 1 ? 'Yesterday' : `${n} days ago`);

/**
 * What to do with units the count didn't find: used up somewhere (the cost goes to the batch that was in
 * that house that day), opened, moved, returned, or written off. The whole selection goes in one call (25
 * at a time) and the server answers per unit; each unit has a key kept across retries, so tapping again
 * after a dropped connection can't record a unit twice.
 */
export function StockCountActionSheet({ units, location, onClose, onDone }: Props) {
  const theme = useTheme();
  const consumable = canConsume(units);
  const options: { value: CountAction; label: string }[] = [
    ...(consumable ? [{ value: 'CONSUMED' as const, label: 'Used up' }] : []),
    { value: 'START', label: 'Start using' },
    { value: 'MOVE', label: 'Move to house' },
    ...(location.type === 'HOUSE' ? [{ value: 'RETURN' as const, label: 'Return to warehouse' }] : []),
    { value: 'DISPOSE', label: 'Disposed' },
  ];
  const [action, setAction] = useState<CountAction>(options[0]!.value);
  const [house, setHouse] = useState<House | null>(location.house);
  const [ago, setAgo] = useState(0);
  const [busy, setBusy] = useState(false);
  const keys = useRef(new Map<string, string>());
  const keyFor = (id: string) => {
    const k = `${id}:${action}:${house?.id ?? ''}:${ago}`;
    if (!keys.current.has(k)) keys.current.set(k, Crypto.randomUUID());
    return keys.current.get(k)!;
  };

  const needsHouse = action === 'CONSUMED' || action === 'START' || action === 'MOVE';
  const date = daysAgo(ago);
  const batchQuery = useGetData<{ batch: CountBatch }>(
    house ? `/houses/${house.id}/batch-on?date=${farmDateParam(date)}` : '',
    ['house-batch-on', house?.id ?? 'none', farmDateParam(date)],
    { enabled: action === 'CONSUMED' && !!house },
  );
  const blocked =
    action === 'CONSUMED'
      ? house
        ? batchQuery.data
          ? consumeBlockReason(batchQuery.data.batch)
          : 'loading'
        : 'house'
      : null;
  const ready = !busy && (!needsHouse || !!house) && blocked === null;

  const n = units.length;
  const what = n === 1 ? units[0]!.item.name : `${n} units`;
  const verb: Record<CountAction, string> = {
    CONSUMED: `Mark ${what} used up`,
    START: `Start using ${what}`,
    MOVE: `Move ${what} to ${house?.name ?? 'house'}`,
    RETURN: `Return ${what} to warehouse`,
    DISPOSE: `Dispose ${what}`,
  };
  const done: Record<CountAction, string> = {
    CONSUMED: `Used up in ${house?.name ?? ''}`,
    START: `In use in ${house?.name ?? ''}`,
    MOVE: `Moved to ${house?.name ?? ''}`,
    RETURN: 'Returned to warehouse',
    DISPOSE: 'Disposed',
  };

  const run = async () => {
    setBusy(true);
    const results = new Map<string, ActionResult>();
    let stopped: string | null = null;
    for (let i = 0; i < units.length; i += BULK_CHUNK) {
      const chunk = units.slice(i, i + BULK_CHUNK);
      // After a call that came back with nothing, don't send the next one on top of it: the first may
      // still be writing on the server and the two would queue on the same lot.
      if (stopped !== null) {
        for (const u of chunk) results.set(u.id, { ok: false, message: stopped });
        continue;
      }
      try {
        const { results: answers } = await apiFetch<{ results: BulkUnitResult[] }>('/stock-units/bulk', {
          method: 'POST',
          body: JSON.stringify({
            action: BULK_ACTION[action],
            ...(needsHouse && { house_id: house!.id }),
            // The real instant, not a day: the server files it under the farm day it falls on.
            ...(action === 'CONSUMED' && { date: date.toISOString() }),
            units: chunk.map((u) => ({ id: u.id, idempotency_key: keyFor(u.id) })),
          }),
        });
        for (const r of answers) results.set(r.id, settle(action, done[action], r));
      } catch (err) {
        // Nothing came back, so nothing is known: the rows stay missing with the reason, and tapping again
        // retries with the same keys.
        stopped = err instanceof ApiError ? err.message : "Couldn't reach the server.";
        for (const u of chunk) results.set(u.id, { ok: false, message: stopped });
      }
    }
    setBusy(false);
    onDone(results);
  };

  return (
    // Not dismissable while it is recording: the answer for each unit is still on its way.
    <SheetModal visible onClose={() => (busy ? undefined : onClose())}>
      <View style={styles.body}>
        <View>
          <AppText variant="h2">What happened?</AppText>
          <AppText variant="caption" color="muted">
            {n === 1 ? units[0]!.item.name : `${n} missing units`}
          </AppText>
        </View>

        <PillSelect options={options} value={action} onChange={setAction} />
        {!consumable && units.some((u) => u.item.category === 'EQUIPMENT') ? (
          <AppText variant="caption" color="muted">
            Equipment isn&apos;t used up. Dispose it when it&apos;s done.
          </AppText>
        ) : null}

        {needsHouse ? (
          <HousePicker value={house} onChange={setHouse} label={action === 'CONSUMED' ? 'Used in' : 'House'} />
        ) : null}

        {action === 'CONSUMED' ? (
          <View style={styles.group}>
            <AppText variant="eyebrow" color="muted">
              When · {farmDayLabel(date)}
            </AppText>
            <PillSelect
              options={DAY_CHOICES.map((d) => ({
                value: String(d),
                label: dayLabel(d),
              }))}
              value={String(ago)}
              onChange={(v) => setAgo(Number(v))}
            />
            <View style={[styles.batch, { backgroundColor: theme.surfaceAlt }]}>
              {!house ? (
                <AppText variant="caption" color="muted">
                  Pick the house it was used in to see which batch pays for it.
                </AppText>
              ) : batchQuery.isLoading ? (
                <Skeleton width="60%" height={18} />
              ) : blocked && blocked !== 'loading' ? (
                <AppText variant="caption" color="critical">
                  {blocked}
                </AppText>
              ) : batchQuery.data?.batch ? (
                <AppText variant="label">
                  Cost goes to {batchQuery.data.batch.batch_code}
                  {batchQuery.data.batch.status === 'SOLD' ? ' (sold, still open)' : ''}
                </AppText>
              ) : null}
            </View>
          </View>
        ) : null}

        {action === 'DISPOSE' ? (
          <AppText variant="caption" color="muted">
            Written off. What was left in it leaves stock and no batch pays for it.
          </AppText>
        ) : null}

        <Button
          label={verb[action]}
          variant={action === 'DISPOSE' ? 'destructive' : 'primary'}
          onPress={run}
          disabled={!ready}
          loading={busy}
          block
        />
      </View>
    </SheetModal>
  );
}

const styles = StyleSheet.create({
  body: { gap: Spacing.lg },
  group: { gap: Spacing.sm },
  batch: { borderRadius: Radius.control, padding: Spacing.md },
});
