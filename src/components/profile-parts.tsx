import { Alert, Linking, Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/text';
import { Icon, type IconName } from '@/components/ui/icon';
import { Size, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { displayValue } from '@/lib/profile-format';

/** Opens the dialer or mail app; a phone with neither says so instead of doing nothing. */
export function openLink(url: string): void {
  Linking.openURL(url).catch(() => Alert.alert("Couldn't open that", 'This phone has no app for it.'));
}

type InfoRowProps = {
  label: string;
  /** Missing, empty or blank shows "Not provided" and the row is not tappable. */
  value?: string | null;
  /** Makes the row tappable (call, write). Ignored when there is no value. */
  onPress?: () => void;
  icon?: IconName;
  last?: boolean;
};

/** A label on the left, its value on the right, an optional action icon, a hairline below. */
export function InfoRow({ label, value, onPress, icon, last }: InfoRowProps) {
  const theme = useTheme();
  const shown = displayValue(value);
  const tappable = !!onPress && !!shown;

  const body = (
    <>
      <AppText variant="label" color="muted" style={styles.rowLabel}>
        {label}
      </AppText>
      <AppText variant="body" color={shown ? 'ink' : 'muted'} style={styles.rowValue}>
        {shown ?? 'Not provided'}
      </AppText>
      {tappable && icon ? <Icon name={icon} size={20} color="primary" /> : null}
    </>
  );

  return (
    <View>
      {tappable ? (
        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${shown}`}
          style={({ pressed }) => [styles.row, pressed && { backgroundColor: theme.surfaceAlt }]}
        >
          {body}
        </Pressable>
      ) : (
        <View style={styles.row}>{body}</View>
      )}
      {last ? null : <View style={[styles.rule, { backgroundColor: theme.line }]} />}
    </View>
  );
}

/** A tappable row that goes somewhere, with a chevron. */
export function NavRow({
  label,
  onPress,
  last,
}: {
  label: string;
  onPress: () => void;
  last?: boolean;
}) {
  const theme = useTheme();
  return (
    <View>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={({ pressed }) => [styles.row, pressed && { backgroundColor: theme.surfaceAlt }]}
      >
        <AppText variant="body" style={styles.rowValue}>
          {label}
        </AppText>
        <Icon name="chevron-right" size={20} color="muted" />
      </Pressable>
      {last ? null : <View style={[styles.rule, { backgroundColor: theme.line }]} />}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: Size.rowSingle,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
  },
  rowLabel: { width: 96 },
  rowValue: { flex: 1 },
  rule: { height: 1, marginHorizontal: Spacing.lg },
});
