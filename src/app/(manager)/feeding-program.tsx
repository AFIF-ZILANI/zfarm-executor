import { useState } from 'react';
import { View, StyleSheet } from 'react-native';

import { FormCard } from '@/components/ui/form-card';
import { FieldError } from '@/components/ui/field-error';
import { FormScreen } from '@/components/ui/form-screen';
import { BatchPicker } from '@/components/ui/batch-picker';
import { ItemPicker } from '@/components/ui/item-picker';
import { NumberField } from '@/components/ui/number-field';
import { PillSelect } from '@/components/ui/pill-select';
import { EmptyState } from '@/components/ui/empty-state';
import { AppText } from '@/components/ui/text';
import { Note } from '@/components/scan-parts';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useProblems } from '@/lib/use-problems';
import { useQueuedSubmit } from '@/lib/use-queued-submit';
import { useGetData, type Paginated } from '@/lib/api';
import { dayOfCycle, expectedCycleDays } from '@/lib/farm';
import type { Batch, Item } from '@/lib/types';

type FeedType = 'PRE_STARTER' | 'STARTER' | 'GROWER' | 'FINISHER' | 'LAYER';

const FEED_TYPES: { value: FeedType; label: string }[] = [
  { value: 'PRE_STARTER', label: 'Pre-starter' },
  { value: 'STARTER', label: 'Starter' },
  { value: 'GROWER', label: 'Grower' },
  { value: 'FINISHER', label: 'Finisher' },
  { value: 'LAYER', label: 'Layer' },
];

type FeedingProgramEntry = {
  id: string;
  feed_type: FeedType;
  start_day: number;
  end_day: number | null;
  item: Item;
};

/** Gaps and overlaps in the day ranges. The server doesn't validate these, so
 *  a silent gap means a batch with no feed type on day 12 and nobody finds out
 *  until the feed hint on the consumption form says "no programme".
 *  docs/layout/17-feeding-program.md. */
function findProblems(rows: FeedingProgramEntry[]): string[] {
  const problems: string[] = [];
  for (let i = 0; i < rows.length - 1; i++) {
    const row = rows[i];
    const next = rows[i + 1];
    if (row.end_day === null) {
      problems.push(`Open-ended phase from d${row.start_day} overlaps later phases`);
      continue;
    }
    if (next.start_day > row.end_day + 1) {
      problems.push(`No feed set for days ${row.end_day + 1}–${next.start_day - 1}`);
    } else if (next.start_day <= row.end_day) {
      problems.push(`Days ${next.start_day}–${row.end_day} are covered twice`);
    }
  }
  return problems;
}

/** docs/layout/17-feeding-program.md — which feed a batch gets, on which days.
 *  A viewer with an editing affordance, not a form: the timeline is the whole
 *  reason this is a screen, because a gap on day 12 is invisible in three rows
 *  of text and obvious in one bar. */
export default function FeedingProgramScreen() {
  const theme = useTheme();
  const submit = useQueuedSubmit();

  const [batch, setBatch] = useState<Batch | null>(null);
  const [feedType, setFeedType] = useState<FeedType | null>(null);
  const [item, setItem] = useState<Item | null>(null);
  const [startDay, setStartDay] = useState('');
  const [endDay, setEndDay] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const { data: existing } = useGetData<Paginated<FeedingProgramEntry>>(
    batch ? `/batch-feeding-programs?batch_id=${batch.id}&limit=100` : '',
    ['batch-feeding-programs', batch?.id ?? 'none'],
    { enabled: !!batch },
  );

  const rows = [...(existing?.results ?? [])].sort((a, b) => a.start_day - b.start_day);
  const problems = findProblems(rows);

  const startNum = Number(startDay);
  const endNum = endDay.trim() ? Number(endDay) : null;
  const { shown, attempt, check, reset } = useProblems({
    batch: batch ? undefined : 'Pick the batch.',
    feed: feedType ? undefined : 'Pick the feed type.',
    item: item ? undefined : 'Pick the feed.',
    start: startNum >= 1 && Number.isInteger(startNum) ? undefined : 'Enter the first day.',
    end: endNum === null || (Number.isInteger(endNum) && endNum >= startNum) ? undefined : "Can't be before the start day.",
  });

  const today = batch ? dayOfCycle(batch.starting_date) : 1;
  const total = batch ? expectedCycleDays(batch) : 35;

  const handleSubmit = async () => {
    if (!check() || !batch || !feedType || !item) return;
    setSubmitting(true);
    try {
      const queued = await submit({
        endpoint: '/batch-feeding-programs',
        body: {
          batch_id: batch.id,
          feed_type: feedType,
          item_id: item.id,
          start_day: startNum,
          ...(endNum !== null && { end_day: endNum }),
        },
      });
      // Stays on the screen to add the next phase — but only clears the fields
      // once the write is actually queued, so a failure doesn't wipe what the
      // manager just typed.
      if (queued) {
        // The emptied form is a new phase, not one with mistakes.
        reset();
        setFeedType(null);
        setItem(null);
        setStartDay('');
        setEndDay('');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <FormScreen
      title="Feeding program"
      attempt={attempt}
      dirty={!!feedType || !!item || !!startDay}
      submit={{
        label: 'Add phase',
        onPress: handleSubmit,
        loading: submitting,
      }}
    >
      <FormCard>
        <BatchPicker value={batch} onChange={setBatch} error={shown.batch} />
      </FormCard>

      {batch && (
        <FormCard title="Program" hint={`Day ${today} today`}>
          {rows.length === 0 ? (
            <EmptyState
              compact
              icon="calendar"
              tint="tintAmber"
              title="No feeding program set for this batch."
              body="Add a phase below to start."
            />
          ) : (
            <>
              {/* Opacity steps rather than distinct hues: the phases don't mean anything different from each other,
                  they're just adjacent. Each sits at its own days, so a gap shows as a gap. */}
              <View style={styles.timelineWrap}>
                <View style={[styles.timeline, { backgroundColor: theme.surfaceAlt }]}>
                  {rows.map((row, i) => {
                    // Days are counted from 1 and both ends are included: days 1-10 is ten days.
                    const from = Math.min(total, row.start_day - 1);
                    const to = Math.min(total, row.end_day ?? total);
                    return (
                      <View
                        key={row.id}
                        style={[
                          styles.phase,
                          {
                            left: `${(from / total) * 100}%`,
                            width: `${(Math.max(0, to - from) / total) * 100}%`,
                            backgroundColor: theme.primary,
                            opacity: Math.max(0.3, 1 - i * 0.22),
                          },
                        ]}
                      />
                    );
                  })}
                </View>
                <View style={styles.axis}>
                  <AppText variant="caption" color="muted">
                    Day 1
                  </AppText>
                  <AppText variant="caption" color="muted">
                    Day {total}
                  </AppText>
                </View>
              </View>

              {rows.map((row) => {
                const isCurrent = today >= row.start_day && (row.end_day === null || today <= row.end_day);
                return (
                  <View key={row.id} style={styles.row}>
                    <View style={styles.flex}>
                      <AppText variant="bodyStrong">
                        {FEED_TYPES.find((f) => f.value === row.feed_type)?.label ?? row.feed_type}
                      </AppText>
                      <AppText variant="caption" color="muted">
                        {row.item.name}
                      </AppText>
                    </View>
                    <View style={styles.when}>
                      <AppText variant="label">
                        {row.end_day === null ? `Day ${row.start_day} on` : `Day ${row.start_day}–${row.end_day}`}
                      </AppText>
                      {isCurrent ? (
                        <AppText variant="caption" color="success">
                          Now
                        </AppText>
                      ) : null}
                    </View>
                  </View>
                );
              })}
            </>
          )}
        </FormCard>
      )}

      {problems.length > 0 && (
        <Note
          icon="alert-triangle"
          tone="warning"
          title="Check the days"
          body={[...problems.slice(0, 3), ...(problems.length > 3 ? [`and ${problems.length - 3} more`] : [])].join('\n')}
        />
      )}

      <FormCard title="Add a phase">
        <PillSelect options={FEED_TYPES} value={feedType} onChange={setFeedType} />
        <FieldError error={shown.feed} />

        <ItemPicker value={item} onChange={setItem} category="FEED" error={shown.item} />

        <View style={styles.days}>
          <View style={styles.flex}>
            <NumberField
              label="Start day"
              value={startDay}
              error={shown.start}
              onChangeText={setStartDay}
              allowDecimal={false}
            />
          </View>
          <View style={styles.flex}>
            <NumberField
              label="End day"
              value={endDay}
              error={shown.end}
              onChangeText={setEndDay}
              allowDecimal={false}
              helper="Blank = open-ended"
            />
          </View>
        </View>
      </FormCard>
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  timelineWrap: { gap: Spacing.xs },
  axis: { flexDirection: 'row', justifyContent: 'space-between' },
  timeline: { height: 24, borderRadius: Radius.control, overflow: 'hidden' },
  phase: { position: 'absolute', top: 0, bottom: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  when: { alignItems: 'flex-end' },
  days: { flexDirection: 'row', gap: Spacing.md },
});
