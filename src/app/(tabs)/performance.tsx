/** @jsxImportSource nativewind */
import { useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import Feather from '@expo/vector-icons/Feather';

import { AdjustmentScale } from '@/components/adjustment-scale';
import { EmptyState, LoadFailed } from '@/components/ui/empty-state';
import { Glass } from '@/components/ui/glass';
import { Divider, HeroButton, HeroFigure, ListCard, Page, SectionHead } from '@/components/ui/page';
import { Skeleton } from '@/components/ui/skeleton';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useSession } from '@/lib/session';
import { useGetData, type Paginated } from '@/lib/api';
import { monthRange, clampAdjustment } from '@/lib/farm';
import { formatMoney, formatSignedPoints } from '@/lib/format';
import { monthOffsetFor, recordForMonth, signedPercent, splitPoints } from '@/lib/performance-view';
import { humanise } from '@/lib/profile-format';
import type { ScoreEntry, PayrollRecord } from '@/lib/types';
import { useNow } from '@/lib/use-now';

const SHOWN = 4;

const monthName = (d: Date) => d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

/**
 * docs/layout/03-my-performance.md — what my points are worth. The loop that
 * makes performance-linked pay mean anything to the person being paid.
 *
 * The open month shows a PROJECTED percentage and no taka figure: the clamp
 * makes points and money non-linear near the edges, and PayrollRecord doesn't
 * exist until an Admin runs payroll. Past months show the real locked figure,
 * never editable.
 */
export default function PerformanceScreen() {
  const theme = useTheme();
  const { employee } = useSession();
  // One stable "now" for the month maths, moved on when the screen comes back into view.
  const [now] = useNow();
  const [monthOffset, setMonthOffset] = useState(0);
  const [allScores, setAllScores] = useState(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);

  const viewed = new Date(now.getFullYear(), now.getMonth() + monthOffset, 1);
  const { from, to } = monthRange(viewed);
  const isCurrentMonth = monthOffset === 0;

  const scoresQ = useGetData<Paginated<ScoreEntry>>(
    `/performance-score-entries?employee_id=${employee?.id ?? ''}&date_from=${from}&date_to=${to}&status=ACTIVE&limit=100`,
    ['performance-score-entries', employee?.id ?? 'none', from],
    { enabled: !!employee },
  );
  const payrollQ = useGetData<Paginated<PayrollRecord>>(
    `/payroll-records?employee_id=${employee?.id ?? ''}&limit=24`,
    ['payroll-records', employee?.id ?? 'none'],
    { enabled: !!employee },
  );

  const entries = scoresQ.data?.results ?? [];
  const records = payrollQ.data?.results ?? [];
  const points = entries.reduce((sum, e) => sum + e.points, 0);
  const { earned, lost } = splitPoints(entries);
  const record = recordForMonth(records, viewed);
  // A locked month shows what was actually applied; an open one shows the projection.
  const adjustment = record ? Number(record.adjustment_percent) : clampAdjustment(points);
  // Not loaded, or failed to load, is unknown, not zero: "0 points" told workers they'd lost them.
  const known = !!scoresQ.data;
  const percent = known || record ? signedPercent(adjustment) : '–';

  const showMonth = (offset: number) => {
    setMonthOffset(Math.min(0, offset));
    setAllScores(false);
  };

  const hero = (
    <>
      {/* Forward is disabled at the current month: there is no future payroll to look at. */}
      <View className="flex-row items-center gap-2">
        <View className="flex-1">
          <Text className="font-body text-caption text-onHero">My points</Text>
          <Text className="font-heading text-title text-onHero">{monthName(viewed)}</Text>
        </View>
        <HeroButton icon="chevron-left" label="Previous month" onPress={() => showMonth(monthOffset - 1)} />
        <HeroButton
          icon="chevron-right"
          label="Next month"
          onPress={() => showMonth(monthOffset + 1)}
          disabled={isCurrentMonth}
        />
      </View>

      <Glass tone="hero" style={{ marginTop: Spacing.xl }}>
        <View className="p-4">
          <Text className="font-body-semibold text-hero text-onHero">{known ? formatSignedPoints(points) : '–'}</Text>
          <Text className="font-body text-caption text-onHero">{isCurrentMonth ? 'Points so far' : 'Points that month'}</Text>
          <View className="mb-4 mt-6">
            <AdjustmentScale points={points} />
          </View>
          <Text className="font-body text-caption text-onHero">
            {record ? 'Applied to this pay: ' : isCurrentMonth ? "Projected on next month's pay: " : 'Payroll has not run yet: '}
            <Text className="font-body-semibold">{percent}</Text>
          </Text>
        </View>
        {entries.length > 0 ? (
          <>
            <View className="mx-4 h-px bg-onHero/30" />
            <View className="flex-row">
              <HeroFigure value={`+${earned}`} label="Earned" />
              <View className="my-4 w-px bg-onHero/30" />
              <HeroFigure value={lost > 0 ? `-${lost}` : '0'} label="Lost" />
            </View>
          </>
        ) : null}
      </Glass>
    </>
  );

  return (
    <Page hero={hero} scrollRef={scroll} onRefresh={() => Promise.allSettled([scoresQ.refetch(), payrollQ.refetch()])}>
      {record ? (
        <>
          <SectionHead title="Payslip" />
          <ListCard>
            <PayRow label="Fixed wage" value={formatMoney(record.fixed_wage)} />
            <Divider />
            <PayRow label={`Performance allowance (${signedPercent(adjustment)})`} value={formatMoney(record.allowance)} />
            <Divider />
            <PayRow label="Total pay" value={formatMoney(record.total_pay)} total />
          </ListCard>
        </>
      ) : null}

      <SectionHead
        title="Points given"
        note={entries.length ? `${entries.length} ${entries.length === 1 ? 'entry' : 'entries'}` : undefined}
      />
      <ListCard>
        {scoresQ.isError && !scoresQ.data ? (
          <LoadFailed what="your points" onRetry={() => void scoresQ.refetch()} />
        ) : !known ? (
          <LoadingRows />
        ) : entries.length === 0 ? (
          <EmptyState
            compact
            icon="award"
            tint="tintAmber"
            title={isCurrentMonth ? 'No points yet this month.' : 'No points that month.'}
          />
        ) : (
          <>
            {(allScores ? entries : entries.slice(0, SHOWN)).map((entry, i) => (
              <View key={entry.id}>
                {i ? <Divider /> : null}
                <ScoreRow entry={entry} />
              </View>
            ))}
            {entries.length > SHOWN ? (
              <Pressable
                onPress={() => setAllScores((v) => !v)}
                accessibilityRole="button"
                className="min-h-tap items-center justify-center border-t border-line active:bg-background"
              >
                <Text className="font-body-medium text-caption text-primary">
                  {allScores ? 'Show less' : `Show all ${entries.length}`}
                </Text>
              </Pressable>
            ) : null}
          </>
        )}
      </ListCard>

      <SectionHead title="Pay history" />
      <ListCard>
        {payrollQ.isError && !payrollQ.data ? (
          <LoadFailed what="your pay history" onRetry={() => void payrollQ.refetch()} />
        ) : !payrollQ.data ? (
          <LoadingRows />
        ) : records.length === 0 ? (
          <EmptyState compact icon="calendar" tint="surfaceAlt" title="First payroll runs at month end." />
        ) : (
          // PayrollRecord is immutable: no edit affordance, ever. Tapping a month opens it at the top.
          records.map((r, i) => {
            const month = new Date(r.month).toLocaleDateString(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' });
            const offset = monthOffsetFor(r.month, now);
            const open = offset === monthOffset;
            const pct = signedPercent(r.adjustment_percent);
            return (
              <View key={r.id}>
                {i ? <Divider /> : null}
                <Pressable
                  onPress={() => {
                    showMonth(offset);
                    scroll.current?.scrollTo({ y: 0, animated: true });
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: open }}
                  accessibilityLabel={`${month}, ${formatSignedPoints(r.score_sum)} points, ${pct}, ${formatMoney(r.total_pay)}`}
                  className={`flex-row items-center gap-4 p-4 active:bg-background ${open ? 'bg-primary/10' : ''}`}
                >
                  <View className="flex-1">
                    <Text className="font-body-medium text-body text-ink">{month}</Text>
                    <Text className="font-body text-caption text-muted">
                      {formatSignedPoints(r.score_sum)} points, {pct} pay
                    </Text>
                  </View>
                  <Text className="font-body-semibold text-body text-ink">{formatMoney(r.total_pay)}</Text>
                  <Feather name="chevron-right" size={24} color={theme.muted} />
                </Pressable>
              </View>
            );
          })
        )}
      </ListCard>
    </Page>
  );
}

function LoadingRows() {
  return (
    <View className="gap-6 p-4">
      <Skeleton height={40} />
      <Skeleton height={40} />
    </View>
  );
}

/** One score: its points, what it was for, why, and who gave it. The reason is never cut short: this is the
 *  only place a worker sees why they were scored. */
function ScoreRow({ entry }: { entry: ScoreEntry }) {
  const good = entry.points > 0;
  const date = new Date(entry.incident_date).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  const from = [entry.given_by?.name, date].filter(Boolean).join(', ');
  return (
    <View
      accessible
      accessibilityLabel={[`${formatSignedPoints(entry.points)} points`, humanise(entry.criterion), entry.reason, from]
        .filter(Boolean)
        .join(', ')}
      className="flex-row gap-4 p-4"
    >
      <View
        className={`items-center justify-center rounded-control ${good ? 'bg-success/10' : 'bg-errorFill'}`}
        style={{ width: 48, height: 48 }}
      >
        <Text className={`font-body-semibold text-body ${good ? 'text-success' : 'text-error'}`}>
          {formatSignedPoints(entry.points)}
        </Text>
      </View>
      <View className="flex-1">
        <Text className="font-body-medium text-body text-ink">{humanise(entry.criterion)}</Text>
        {entry.reason ? <Text className="font-body text-caption text-ink">{entry.reason}</Text> : null}
        <Text className="font-body text-caption text-muted">{from}</Text>
      </View>
    </View>
  );
}

function PayRow({ label, value, total }: { label: string; value: string; total?: boolean }) {
  return (
    <View className="flex-row items-center gap-4 p-4">
      <Text className={`flex-1 text-body ${total ? 'font-body-medium text-ink' : 'font-body text-muted'}`}>{label}</Text>
      <Text className={`text-ink ${total ? 'font-body-semibold text-figure' : 'font-body text-body'}`}>{value}</Text>
    </View>
  );
}
