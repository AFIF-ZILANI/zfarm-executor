import { Pressable, View, StyleSheet } from 'react-native';

import { AppText } from '@/components/ui/text';
import { FormCard } from '@/components/ui/form-card';
import { Icon, IconTile, type IconName } from '@/components/ui/icon';
import { SegmentedToggle } from '@/components/ui/segmented-toggle';
import type { ScanRow } from '@/components/ui/qr-scanner';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { Mode } from '@/lib/scan-actions';

/** Manual (confirm each unit) or Auto (record matching units straight away). */
export function ScanModeField({ value, onChange }: { value: Mode; onChange: (m: Mode) => void }) {
  return (
    <View style={styles.group}>
      <AppText variant="eyebrow" color="muted">
        When I scan
      </AppText>
      <SegmentedToggle
        height={48}
        options={[
          { value: 'manual', label: 'Ask me first' },
          { value: 'auto', label: 'Record at once' },
        ]}
        value={value}
        onChange={onChange}
      />
      <AppText variant="caption" color="muted">
        {value === 'manual'
          ? 'Each unit is shown for you to confirm or cancel.'
          : 'A unit that matches is recorded straight away. Anything that does not match stops and says why.'}
      </AppText>
    </View>
  );
}

/** The session's results, newest first. Renders nothing until there is one. */
export function ScanResults({ rows, done }: { rows: ScanRow[]; done: string }) {
  if (rows.length === 0) return null;
  const ok = rows.filter((r) => r.state === 'ok').length;
  return (
    <FormCard title="Scanned" hint={`${ok} ${done}`}>
      {rows.map((row, i) => (
        <View key={`${row.id}-${i}`} style={styles.row}>
          <Icon
            name={row.state === 'ok' ? 'check-circle' : 'alert-circle'}
            size={20}
            color={row.state === 'ok' ? 'success' : 'critical'}
          />
          <View style={styles.flex}>
            <AppText variant="bodyStrong">{row.label}</AppText>
            {row.message ? (
              <AppText variant="caption" color="critical">
                {row.message}
              </AppText>
            ) : null}
          </View>
        </View>
      ))}
    </FormCard>
  );
}

const NOTE_FILL = { critical: 'tintRed', warning: 'tintAmber', success: 'tintGreen' } as const;

/** A tinted note in place of the action it explains: why scanning is off, or that the job is finished. */
export function Note({ icon, tone, title, body }: { icon: IconName; tone: 'critical' | 'warning' | 'success'; title: string; body: string }) {
  const theme = useTheme();
  return (
    // The tint is see-through: straight on the page's blue-grey the amber turned grey, so it gets a card under it.
    <View style={[styles.noteBase, { backgroundColor: theme.surface }]}>
      <View style={[styles.note, { backgroundColor: theme[NOTE_FILL[tone]] }]}>
        <Icon name={icon} size={20} color={tone} />
        <View style={styles.flex}>
          <AppText variant="bodyStrong">{title}</AppText>
          <AppText variant="caption" color="muted">
            {body}
          </AppText>
        </View>
      </View>
    </View>
  );
}

/** One code found by typing part of it. */
export function CodeRow({ icon, title, note, onPress }: { icon: IconName; title: string; note: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <IconTile name={icon} tint="surfaceAlt" color="muted" size={40} />
      <View style={styles.flex}>
        <AppText variant="bodyStrong" numberOfLines={1}>
          {title}
        </AppText>
        <AppText variant="caption" color="muted">
          {note}
        </AppText>
      </View>
      <Icon name="chevron-right" size={20} color="muted" />
    </Pressable>
  );
}

/** These screens check every code against the server, so they can't run offline. */
export function OfflineNote({ what }: { what: string }) {
  return (
    <Note
      icon="wifi-off"
      tone="critical"
      title={`${what} needs a connection.`}
      body="Each code is checked against the server as you scan. Everything else in the app still works offline."
    />
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  group: { gap: Spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, minHeight: 40 },
  pressed: { opacity: 0.7 },
  noteBase: { borderRadius: Radius.card, overflow: 'hidden' },
  note: { flexDirection: 'row', gap: Spacing.md, padding: Spacing.lg },
});
