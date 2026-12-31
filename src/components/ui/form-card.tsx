import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/text';
import { Radius, Spacing, elevation } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';

/** A white card that groups the fields of one idea ("Where", "How many") so a long form reads as a few
 *  steps, not one endless column. Fields inside keep their own labels; the title names the group. */
export function FormCard({
  title,
  hint,
  action,
  children,
}: {
  title?: string;
  hint?: string;
  /** One thing to do to the whole group ("Select all"), in place of the hint. */
  action?: { label: string; onPress: () => void };
  children: ReactNode;
}) {
  const theme = useTheme();
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';

  return (
    <View style={[styles.wrap, !!title && styles.titled]}>
      {title ? (
        <View style={styles.head}>
          <AppText variant="h2" style={styles.title}>
            {title}
          </AppText>
          {hint ? (
            <AppText variant="caption" color="muted">
              {hint}
            </AppText>
          ) : null}
          {action ? (
            <Pressable onPress={action.onPress} accessibilityRole="button" hitSlop={Spacing.md}>
              <AppText variant="label" color="primary">
                {action.label}
              </AppText>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      <View style={[styles.card, { backgroundColor: theme.surface }, elevation(scheme, 'card')]}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.sm },
  // With the form's own gap this makes the 32 between sections.
  titled: { marginTop: Spacing.md },
  // All the room there is: sized to its own words, Android drops the last one ("What was used" lost "used").
  title: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: Spacing.sm },
  card: { borderRadius: Radius.card, padding: Spacing.lg, gap: Spacing.lg },
});
