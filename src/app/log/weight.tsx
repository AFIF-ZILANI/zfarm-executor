import { useState } from 'react';
import { useLocalSearchParams } from 'expo-router';

import { FormCard } from '@/components/ui/form-card';
import { FormScreen } from '@/components/ui/form-screen';
import { HousePicker, usePrefillHouse } from '@/components/ui/house-picker';
import { BatchResolver, useResolvedBatch } from '@/components/ui/batch-resolver';
import { NumberField } from '@/components/ui/number-field';
import { TextField } from '@/components/ui/text-field';
import { useSession } from '@/lib/session';
import { useProblems } from '@/lib/use-problems';
import { useQueuedSubmit } from '@/lib/use-queued-submit';
import { useSave } from '@/lib/use-save';

/** docs/layout/09-log-weight.md. The server enforces one sample per
 *  (batch, house, day) — the server files the sample under the farm day of
 *  the instant we send (it knows the day-start hour), so same-day resubmits
 *  collide on that constraint. Send the real instant: truncating to the
 *  phone's local midnight is 18:00 UTC the day before and lands a day early.
 *  There's no update endpoint for WeightRecords
 *  (create+list only), so a same-day duplicate surfaces through the outbox's
 *  normal dead-letter path rather than a bespoke "replace" flow. */
export default function WeightScreen() {
  const params = useLocalSearchParams<{ house_id?: string; task_id?: string }>();
  const { employee } = useSession();
  const submit = useQueuedSubmit();

  const [house, setHouse] = usePrefillHouse(params.house_id);
  const [averageWeight, setAverageWeight] = useState('');
  const [sampleSize, setSampleSize] = useState('');
  const [note, setNote] = useState('');
  const { saving, run } = useSave();

  const { balance } = useResolvedBatch(house?.id);
  const avgNum = Number(averageWeight);
  const sampleNum = Number(sampleSize);
  const { shown, attempt, check, reset } = useProblems({
    house: house ? undefined : 'Pick the house.',
    average: avgNum > 0 ? undefined : 'Enter the average weight.',
    sample: sampleNum > 0 && Number.isInteger(sampleNum) ? undefined : 'Enter how many birds you weighed.',
  });

  const handleSubmit = async () => {
    if (!check() || !house || !employee) return;
    // Captured at tap time: an offline submit keeps the day it was weighed, not the day it syncs.
    const weighedAt = new Date().toISOString();

    await run('Recording…', 'Recorded', () =>
      submit({
        endpoint: '/weight-records',
        body: {
          house_id: house.id,
          average_wt_grams: avgNum,
          sample_size: sampleNum,
          date: weighedAt,
          // The server refuses an empty note, so a blank box is left out.
          ...(note.trim() && { note: note.trim() }),
          ...(balance && { batch_id: balance.batch_id }),
        },
        taskId: params.task_id,
      }),
      // Ready for the next one. A task is one record, so its form closes instead.
      params.task_id
        ? undefined
        : () => {
            reset();
            // One sample per house per day: the next one is another house.
            setHouse(null);
            setAverageWeight('');
            setSampleSize('');
            setNote('');
          },
    );
  };

  return (
    <FormScreen
      title="Log weight"
      hint="One sample per house per day: weigh a handful and enter their average."
      attempt={attempt}
      dirty={!!averageWeight || !!sampleSize || !!note}
      submit={{
        label: avgNum > 0 ? `Record ${avgNum.toLocaleString()} g average` : 'Record weight',
        onPress: handleSubmit,
        saving,
      }}
    >
      <FormCard>
        <HousePicker withBirds value={house} onChange={setHouse} error={shown.house} />
        <BatchResolver houseId={house?.id} />
      </FormCard>

      <FormCard title="The sample">
        {/* Grams is a fixed suffix, not a picker — the server stores grams and
            there is no second unit. */}
        <NumberField
          label="Average weight"
          value={averageWeight}
          onChangeText={setAverageWeight}
          unit="g"
          error={shown.average}
          autoFocus
        />
        <NumberField
          label="Birds weighed"
          value={sampleSize}
          onChangeText={setSampleSize}
          unit="birds"
          error={shown.sample}
          allowDecimal={false}
          quick={[10, 20, 50, 100]}
        />
        <TextField
          label="Note (optional)"
          placeholder="e.g. weighed after the feed"
          value={note}
          onChangeText={setNote}
          maxLength={200}
        />
      </FormCard>
    </FormScreen>
  );
}
