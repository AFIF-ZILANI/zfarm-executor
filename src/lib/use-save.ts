import { useRef, useState } from 'react';
import { useNavigation } from 'expo-router';
import * as Haptics from 'expo-haptics';

import { goBack } from '@/lib/nav';

/** Storing a record on the phone is instant, so the spinner and the tick are held long enough to be seen. */
const MIN_SPIN_MS = 600;
const DONE_HOLD_MS = 700;
/** When the tick has been seen and the form has been emptied or has slid away. Refreshing the lists before this
 *  would change the numbers of the record being saved. */
const SETTLED_MS = MIN_SPIN_MS + DONE_HOLD_MS + 300;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
export const settled = () => wait(SETTLED_MS);

/** What the Save bar shows while a save runs. Null when there is none. */
export type Saving = { label: string; done: boolean } | null;

/**
 * The same end to every action: the button says it is saving, then shows a tick. Then `stay` empties the form for
 * the next record; without it (one record to fix, one task to finish) the screen closes.
 * `work` starts at once and is never delayed by what is shown; false (or a throw) puts the button back.
 * Give `saving` to the Save bar.
 */
export function useSave() {
  const navigation = useNavigation();
  const [saving, setSaving] = useState<Saving>(null);
  const running = useRef(false);

  const run = async (doing: string, done: string, work: () => Promise<boolean>, stay?: () => void) => {
    // A second tap before the first render would send it twice.
    if (running.current) return;
    running.current = true;
    setSaving({ label: doing, done: false });
    let closing = false;
    try {
      const [ok] = await Promise.all([work(), wait(MIN_SPIN_MS)]);
      if (!ok) return;
      setSaving({ label: done, done: true });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      await wait(DONE_HOLD_MS);
      if (stay) {
        stay();
        return;
      }
      closing = true;
      // The phone's own Back may have closed it already: going back again would close the screen under it.
      if (navigation.isFocused()) goBack();
    } finally {
      // A closing screen keeps its tick while it slides away.
      if (!closing) {
        running.current = false;
        setSaving(null);
      }
    }
  };

  return { saving, run };
}
