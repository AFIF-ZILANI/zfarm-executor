/** What the person chose for light/dark. Pure, so it can be tested without React Native. */
export type AppearancePref = 'system' | 'light' | 'dark';

/** What someone who never chose gets, whatever their phone is set to (owner's call, 2026-12-31). */
export const DEFAULT_APPEARANCE: AppearancePref = 'light';

/** Anything but an exact saved value means the default: a corrupt or missing entry must never throw at startup. */
export function parseAppearance(raw: unknown): AppearancePref {
  return raw === 'light' || raw === 'dark' || raw === 'system' ? raw : DEFAULT_APPEARANCE;
}

/** Native scheme for React Native 0.86.3: 'unspecified' follows the system, not null. */
export function nativeScheme(pref: AppearancePref): 'light' | 'dark' | 'unspecified' {
  return pref === 'system' ? 'unspecified' : pref;
}
