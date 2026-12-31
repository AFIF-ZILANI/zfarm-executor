import { useCallback, useState } from 'react';
import { Appearance } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { DEFAULT_APPEARANCE, parseAppearance, nativeScheme, type AppearancePref } from '@/lib/appearance-pref';

export type { AppearancePref };

const KEY = 'fms:appearance';

/** The choice in force. The root layout loads it before the first screen is drawn. */
let current: AppearancePref = DEFAULT_APPEARANCE;

/** The saved choice, or the default when there is none or storage is unavailable. */
export async function loadAppearance(): Promise<AppearancePref> {
  try {
    current = parseAppearance(await AsyncStorage.getItem(KEY));
  } catch {
    // Unreadable storage: the default stands.
  }
  return current;
}

/** Every screen reads the scheme through one hook, so overriding it here re-themes the app. */
export function applyAppearance(pref: AppearancePref): void {
  // react-native-web has no override, so on web the choice is saved but cannot re-theme.
  if (typeof Appearance.setColorScheme === 'function') Appearance.setColorScheme(nativeScheme(pref));
}

async function saveAppearance(pref: AppearancePref): Promise<void> {
  current = pref;
  try {
    await AsyncStorage.setItem(KEY, pref);
  } catch {
    // The choice still applies for this session; it just won't survive a restart.
  }
  applyAppearance(pref);
}

/** The current choice and a setter that applies and saves it. */
export function useAppearance() {
  const [pref, setPref] = useState(() => current);

  const choose = useCallback((next: AppearancePref) => {
    setPref(next);
    void saveAppearance(next);
  }, []);

  return [pref, choose] as const;
}
