/** @jsxImportSource nativewind */
import { Text, View } from 'react-native';

import { formatSignedPoints } from '@/lib/format';
import { humanise } from '@/lib/profile-format';
import type { ScoreEntry } from '@/lib/types';

/** One score: its points, what it was for, why, and who gave it. The reason is never cut short: this is the
 *  only place a worker sees why they were scored. */
export function ScoreRow({ entry, givenBy = entry.given_by?.name }: { entry: ScoreEntry; givenBy?: string }) {
  const good = entry.points > 0;
  const date = new Date(entry.incident_date).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  const from = [givenBy, date].filter(Boolean).join(', ');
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
