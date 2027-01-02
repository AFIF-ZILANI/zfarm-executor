import { useState } from 'react';
import { View, StyleSheet } from 'react-native';

import { FormCard } from '@/components/ui/form-card';
import { FormScreen } from '@/components/ui/form-screen';
import { ItemPicker } from '@/components/ui/item-picker';
import { TextField } from '@/components/ui/text-field';
import { SegmentedToggle } from '@/components/ui/segmented-toggle';
import { AppText } from '@/components/ui/text';
import { Spacing } from '@/constants/theme';
import { useSession } from '@/lib/session';
import { useProblems } from '@/lib/use-problems';
import { useQueuedSubmit } from '@/lib/use-queued-submit';
import { useSave } from '@/lib/use-save';
import type { Item } from '@/lib/types';

type AlertType = 'FEED' | 'MEDICINE';
type AlertLevel = 'INFO' | 'WARNING' | 'CRITICAL';

/** The one segmented control whose active segment is coloured: the level *is*
 *  a status, and status colours mean something. docs/layout/20-flag-low-stock.md. */
const LEVELS = [
  { value: 'INFO' as const, label: 'Info', activeTint: 'tintBlue' as const, activeColor: 'info' as const },
  { value: 'WARNING' as const, label: 'Warning', activeTint: 'tintAmber' as const, activeColor: 'warning' as const },
  { value: 'CRITICAL' as const, label: 'Critical', activeTint: 'tintRed' as const, activeColor: 'critical' as const },
];

const VERB: Record<AlertLevel, string> = {
  INFO: 'Raise notice',
  WARNING: 'Raise warning',
  CRITICAL: 'Raise critical alert',
};

/**
 * docs/layout/20-flag-low-stock.md. Raises a reorder signal without touching
 * Purchases — finance stays Admin's, because raising a signal and committing
 * farm money are different authority levels.
 *
 * Alerts has no actor column anywhere in the schema (no raised_by_id), so the
 * manager's name is prefixed into the description. It's a compromise and it
 * should read like one — worth a real field later, not worth a migration now.
 *
 * No confirm dialog and no threshold guard: this is the cheapest write in the
 * app, and every gram of friction means a farm runs out of feed on a Sunday.
 */
export default function FlagStockScreen() {
  const { employee } = useSession();
  const submit = useQueuedSubmit();

  const [item, setItem] = useState<Item | null>(null);
  const [type, setType] = useState<AlertType>('FEED');
  const [level, setLevel] = useState<AlertLevel>('WARNING');
  const [title, setTitle] = useState('');
  const [titleTouched, setTitleTouched] = useState(false);
  const [description, setDescription] = useState('');
  const { saving, run } = useSave();

  const { shown, attempt, check, reset } = useProblems({ title: title.trim() ? undefined : 'Pick an item above, or write what is low.' });

  const handleSubmit = async () => {
    if (!check() || !employee) return;
    const raisedBy = `Raised by ${employee.profile.name}`;
    const body = description.trim() ? `${raisedBy}. ${description.trim()}` : raisedBy;
    await run('Sending…', 'Sent', () =>
      submit({
        endpoint: '/alerts',
        body: {
          title: title.trim(),
          type,
          level,
          description: body,
          // What makes the alert actionable on the Admin side — without it
          // they get a sentence and have to go find the item.
          ...(item && { related_id: item.id }),
        },
      }),
      // Ready for the next one.
      () => {
        reset();
        setItem(null);
        setLevel('WARNING');
        setTitle('');
        setTitleTouched(false);
        setDescription('');
      },
    );
  };

  return (
    <FormScreen
      title="Flag low stock"
      hint="Tell the managers an item is running out. They see it in their alerts."
      attempt={attempt}
      dirty={!!item || !!title || !!description}
      submit={{
        label: VERB[level],
        onPress: handleSubmit,
        saving,
      }}
    >
      <FormCard title="Which item">
        <ItemPicker
          value={item}
          onChange={(next) => {
            setItem(next);
            if (!titleTouched) setTitle(`Low stock: ${next.name}`);
            // Default the type from the item's category, still overridable.
            if (['MEDICINE', 'VACCINE', 'SUPPLEMENT'].includes(next.category)) setType('MEDICINE');
            else if (next.category === 'FEED') setType('FEED');
          }}
        />

        <View style={styles.group}>
          <AppText variant="eyebrow" color="muted">
            Type
          </AppText>
          <SegmentedToggle
            options={[
              { value: 'FEED', label: 'Feed' },
              { value: 'MEDICINE', label: 'Medicine' },
            ]}
            value={type}
            onChange={setType}
          />
        </View>
      </FormCard>

      <FormCard title="How urgent">
        <SegmentedToggle options={LEVELS} value={level} onChange={setLevel} />
      </FormCard>

      <FormCard title="The message">
        <TextField
          label="Title"
          value={title}
          error={shown.title}
          onChangeText={(t) => {
            setTitle(t);
            setTitleTouched(true);
          }}
        />
        <TextField
          label="Description"
          value={description}
          onChangeText={setDescription}
          placeholder="How much is left, and how long it lasts"
          multiline
        />
      </FormCard>
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  group: { gap: Spacing.sm },
});
