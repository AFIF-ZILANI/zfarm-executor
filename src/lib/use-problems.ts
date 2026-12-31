import { useState } from 'react';
import * as Haptics from 'expo-haptics';

export type Problems<K extends string> = Partial<Record<K, string>>;

/**
 * A form's Save button is never dead: tapping it early marks each field that needs a look, in its own place.
 * `shown` is what to put on the fields: nothing until the first try. `check()` is called on Save and is true when
 * the form can go. Pass `attempt` to FormScreen, which brings the first marked field into view.
 */
export function useProblems<K extends string>(problems: Problems<K>) {
  const [attempt, setAttempt] = useState(0);
  const check = () => {
    if (!Object.values(problems).some(Boolean)) return true;
    setAttempt((n) => n + 1);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    return false;
  };
  const shown: Problems<K> = attempt > 0 ? problems : {};
  return { shown, attempt, check, reset: () => setAttempt(0) };
}
