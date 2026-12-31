/**
 * The Hisab Khata palette, the one place its hex values live. constants/theme.ts builds the app's colour roles
 * from it, and tailwind.config.js turns it into classes (through the CSS variables `ledgerVars` makes, so a class
 * follows light and dark).
 *
 * Reworked 2026-12-30 (docs/superpowers/specs/2026-12-30-glass-redesign-design.md): deeper ground so cards stand out,
 * a richer blue, amber alerts, and the blue header with its glass.
 *
 * Light: approved 2026-11-10. `warning` (a ledger ochre) added on request the same day, for "needs a look"
 * states (waiting to upload, low stock, an unusual count) so red stays for losses, deaths and errors.
 * Dark: derived from light (deep ink ground, the same hues lifted for contrast); shipped in 1.0.11 for the user to judge on the phone.
 */
const light = {
  primary: '#1B3F6B',
  onPrimary: '#FFFFFF',
  background: '#E4EAF1',
  surface: '#FFFFFF',
  ink: '#26313F',
  muted: '#515D6D',
  // Labels under the plus menu's icons: softer than ink, still readable over glass.
  menuLabel: '#3D4857',
  line: '#D3DBE5',
  // What you type or pick into: a step off the white card, lighter than the ground.
  field: '#F5F7FA',
  success: '#1F7A48',
  warning: '#7A5000',
  warningFill: '#F6E8C8',
  error: '#B3261E',
  errorFill: '#F7DEDB',
  // The header band, and the night sky behind its farm drawing.
  hero: '#132D4F',
  onHero: '#FFFFFF',
};

const dark = {
  primary: '#A9C6EC',
  onPrimary: '#0F1B2D',
  background: '#0C131D',
  surface: '#1A2534',
  ink: '#DCE3EC',
  muted: '#A3AFBF',
  menuLabel: '#C6D0DC',
  line: '#314054',
  field: '#121B28',
  success: '#6FC293',
  warning: '#E9BE6E',
  warningFill: '#3A2E17',
  error: '#F2877D',
  errorFill: '#43211F',
  hero: '#12263F',
  onHero: '#FFFFFF',
};

/** '#1F3A5F' -> '31 58 95', the form Tailwind's `rgb(var(--x) / <alpha-value>)` needs. */
const triplet = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(' ');

/** CSS variables for one palette, set on the root view so every class resolves against the current scheme. */
const ledgerVars = (palette) =>
  Object.fromEntries(Object.entries(palette).map(([role, hex]) => [`--ledger-${role}`, triplet(hex)]));

module.exports = { light, dark, ledgerVars };
