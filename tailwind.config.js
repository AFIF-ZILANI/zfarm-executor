/**
 * The Hisab Khata design system (picked 2026-11-10): the ruled ledger every Bangladeshi business keeps.
 * Ink blue for actions, red only for losses and deaths, Tiro Bangla headings, Hind Siliguri for everything
 * else (it carries ৳ and Bangla).
 *
 * Reworked 2026-12-30: docs/superpowers/specs/2026-12-30-glass-redesign-design.md.
 *
 * The palette, spacing and radius *replace* Tailwind's defaults rather than extend them, so a class can
 * only ever produce an approved value. Colours live in src/constants/ledger.js.
 *
 * NativeWind is opt-in per file: a file that uses `className` starts with `/** @jsxImportSource nativewind *\/`.
 * It is not set globally in Babel because NativeWind's JSX wrapper replaces every Pressable and drops the
 * `style={({ pressed }) => ...}` form the rest of the app's buttons use. Font names are the keys `FontAssets` loads them under
 * (constants/theme.ts).
 *
 * @type {import('tailwindcss').Config}
 */
module.exports = {
  content: ['./src/**/*.{js,jsx,ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    // Each role reads a CSS variable set on the root view (ledgerVars), so one class follows light and dark.
    colors: {
      transparent: 'transparent',
      ...Object.fromEntries(
        Object.keys(require('./src/constants/ledger').light).map((role) => [role, `rgb(var(--ledger-${role}) / <alpha-value>)`]),
      ),
    },
    spacing: {
      0: '0px',
      px: '1px',
      1: '4px',
      2: '8px',
      4: '16px',
      6: '24px',
      8: '32px',
    },
    borderRadius: {
      none: '0px',
      DEFAULT: '16px',
      control: '12px',
      // Circles and capsules only (avatars, badges, progress bars).
      full: '9999px',
    },
    fontFamily: {
      heading: ['TiroBangla_400Regular'],
      body: ['HindSiliguri_400Regular'],
      'body-medium': ['HindSiliguri_500Medium'],
      'body-semibold': ['HindSiliguri_600SemiBold'],
      'body-bold': ['HindSiliguri_700Bold'],
    },
    fontSize: {
      // The same five sizes as `Type` in constants/theme.ts.
      tab: ['12px', '16px'],
      caption: ['14px', '20px'],
      body: ['17px', '24px'],
      title: ['24px', '32px'],
      figure: ['24px', '32px'],
      hero: ['40px', '48px'],
    },
    extend: {
      // Sizes, not spacing: tap targets and fixed glyph boxes.
      height: { bar: '8px', avatar: '40px', icon: '48px', tap: '56px' },
      width: { avatar: '40px', icon: '48px' },
      minHeight: { tap: '56px', row: '64px' },
    },
  },
  plugins: [],
};
