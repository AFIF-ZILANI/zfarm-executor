import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';

import { FormCard } from '@/components/ui/form-card';
import { FormScreen } from '@/components/ui/form-screen';
import { HousePicker, usePrefillHouse } from '@/components/ui/house-picker';
import { BatchResolver, houseProblem, useResolvedBatch } from '@/components/ui/batch-resolver';
import { NumberField } from '@/components/ui/number-field';
import { TextField } from '@/components/ui/text-field';
import { PickerField } from '@/components/ui/picker-field';
import { PillSelect } from '@/components/ui/pill-select';
import { AppText } from '@/components/ui/text';
import { Spacing } from '@/constants/theme';
import { useGetData, type Paginated } from '@/lib/api';
import { openCasesIn, type DiseaseCase } from '@/lib/disease-cases';
import { ask } from '@/lib/ask';
import { useSession } from '@/lib/session';
import { useProblems } from '@/lib/use-problems';
import { useQueuedSubmit } from '@/lib/use-queued-submit';
import { goBack } from '@/lib/nav';

/** Warn past this share of the house's live birds. A fat-fingered 50 for 5 is
 *  the costly typo here, and this write decrements BatchHouseBalance for real.
 *  docs/layout/07-log-mortality.md. */
/** Server MortalityCause: what the worker thinks killed the birds. Unknown is stored as null. */
type MortalityCause = 'NATURAL' | 'INJURY' | 'ACCIDENT' | 'DISEASE' | 'WEAKNESS';

// Unknown first, as the default: a guess the worker didn't make is worse than none.
const CAUSE_OPTIONS: { value: MortalityCause | 'UNKNOWN'; label: string }[] = [
  { value: 'UNKNOWN', label: 'Unknown' },
  { value: 'NATURAL', label: 'Normal loss' },
  { value: 'INJURY', label: 'Fighting or pecking' },
  { value: 'ACCIDENT', label: 'Accident' },
  { value: 'DISEASE', label: 'Sick' },
  { value: 'WEAKNESS', label: 'Weak or unhealthy' },
];

const WARN_RATIO = 0.02;

/** Queuing is instant, so the spinner and the tick are held long enough to be seen. */
const MIN_SPIN_MS = 600;
const DONE_HOLD_MS = 700;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** docs/layout/07-log-mortality.md. Count is focused on mount only when the
 *  house came prefilled; otherwise the house is picked first, so no keyboard
 *  over the picker. Warns but never blocks: a real mass-mortality
 *  event is exactly when the app must not argue. */
export default function MortalityScreen() {
  const params = useLocalSearchParams<{ house_id?: string; task_id?: string }>();
  const { employee } = useSession();
  const submit = useQueuedSubmit();

  const [house, setHouse] = usePrefillHouse(params.house_id);
  const [count, setCount] = useState('');
  const [causeNote, setCauseNote] = useState('');
  const [cause, setCause] = useState<MortalityCause | 'UNKNOWN'>('UNKNOWN');
  const [pickedCase, setPickedCase] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  const flock = useResolvedBatch(house?.id);
  const { balance } = flock;
  // Open outbreaks in this house; picking one puts these deaths down to it (the case's death count).
  const cases = useGetData<Paginated<DiseaseCase>>(
    balance ? `/disease-cases?batch_id=${balance.batch_id}&status=ACTIVE&limit=100` : '',
    ['disease-cases', balance?.batch_id ?? 'none', 'active'],
    { enabled: !!balance },
  );
  const casesFailed = cases.isError && !cases.data;
  const openCases = openCasesIn(cases.data?.results ?? [], house?.id);
  // A case picked for another house no longer applies once the house changes.
  const diseaseCaseId = openCases.some((c) => c.id === pickedCase) ? pickedCase : null;
  const countNum = Number(count);
  const { shown, attempt, check } = useProblems({
    house: houseProblem(house, flock),
    count: countNum > 0 && Number.isInteger(countNum) ? undefined : 'Enter how many birds died.',
  });
  const overThreshold = balance ? countNum > balance.quantity * WARN_RATIO : false;

  // The cheapest possible sanity check, and it catches the decimal-place error
  // a threshold on absolute count never would: 12 deaths is routine in a flock
  // of 5,000 and catastrophic in a flock of 200.
  const share = balance && balance.quantity > 0 && countNum > 0
    ? (countNum / balance.quantity) * 100
    : null;

  const doSubmit = async () => {
    if (!house || !balance || !employee) return;
    setSubmitting(true);
    try {
      const [queued] = await Promise.all([submit({
        endpoint: '/mortality-logs',
        body: {
          batch_id: balance.batch_id,
          house_id: house.id,
          count_died: countNum,
          date: new Date().toISOString(),
          ...(causeNote.trim() && { cause_note: causeNote.trim() }),
          // Unknown is stored as null, so it's simply left out.
          ...(cause !== 'UNKNOWN' && { suspected_cause: cause }),
          ...(diseaseCaseId && { disease_case_id: diseaseCaseId }),
        },
        taskId: params.task_id,
      }), wait(MIN_SPIN_MS)]);
      if (queued) {
        setDone(true);
        await wait(DONE_HOLD_MS);
        goBack();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = () => {
    if (submitting || done || !check()) return;
    if (overThreshold) {
      ask(
        `Record ${countNum} death${countNum === 1 ? '' : 's'} in ${house?.name}?`,
        `That's ${share?.toFixed(1)}% of the ${balance?.quantity.toLocaleString()} live birds in this house.`,
        [
          { text: 'Go back and check', style: 'cancel' },
          { text: 'Yes, record', style: 'destructive', onPress: doSubmit },
        ],
      );
      return;
    }
    void doSubmit();
  };

  return (
    <FormScreen
      title="Log mortality"
      hint="Deaths come off the house's live count."
      attempt={attempt}
      dirty={!!count || !!causeNote || cause !== 'UNKNOWN'}
      submit={{
        label: done
          ? 'Recorded'
          : submitting
            ? 'Recording…'
            : countNum === 1
              ? 'Record death'
              : 'Record deaths',
        icon: done ? 'check' : undefined,
        onPress: handleSubmit,
        loading: submitting && !done,
      }}
    >
      <FormCard>
        <HousePicker withBirds value={house} onChange={setHouse} error={shown.house} />
        <BatchResolver houseId={house?.id} />
      </FormCard>

      <FormCard>
        <NumberField
          label="Birds that died"
          value={count}
          onChangeText={setCount}
          autoFocus={!!params.house_id}
          allowDecimal={false}
          steppers
          hero
          quick={[1, 2, 5, 10]}
          error={shown.count}
          warn={overThreshold}
          helper={
            share === null
              ? undefined
              : overThreshold
                ? `${countNum} is ${share.toFixed(1)}% of the flock. Unusual — check the count.`
                : `${share.toFixed(2)}% of the flock`
          }
          helperColor={overThreshold ? 'warning' : 'muted'}
        />
        {/* Shown on a failed load too: hiding the field would read as "no open cases". */}
        {openCases.length > 0 || casesFailed ? (
          <PickerField
            label="Disease"
            placeholder="None"
            helper={casesFailed ? "Couldn't check for open disease cases." : 'Pick one if these deaths come from an open case.'}
            onRetry={casesFailed ? () => void cases.refetch() : undefined}
            value={openCases.find((c) => c.id === diseaseCaseId) ?? null}
            options={openCases}
            getKey={(c) => c.id}
            getLabel={(c) => c.disease.label}
            onChange={(c) => {
              setPickedCase(c.id);
              // Deaths put down to an outbreak died sick; don't override a cause already picked.
              if (cause === 'UNKNOWN') setCause('DISEASE');
            }}
            onClear={() => setPickedCase(null)}
          />
        ) : null}
        <View style={styles.group}>
          <AppText variant="eyebrow" color="muted">
            Likely cause
          </AppText>
          <PillSelect options={CAUSE_OPTIONS} value={cause} onChange={setCause} columns={2} />
        </View>
        <TextField
          label="Details (optional)"
          placeholder="e.g. heat stress, crushed at the feeder"
          value={causeNote}
          onChangeText={setCauseNote}
          multiline
        />
      </FormCard>
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  group: { gap: Spacing.sm },
});
