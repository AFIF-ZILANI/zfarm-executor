/** Appearance preference parsing. Run: `bun src/lib/appearance-pref.test.ts`. */

import assert from 'node:assert/strict';

import { parseAppearance, nativeScheme } from './appearance-pref';

assert.equal(parseAppearance('light'), 'light');
assert.equal(parseAppearance('dark'), 'dark');
assert.equal(parseAppearance('system'), 'system');

// A missing, junk or wrong-typed saved value never throws; it means light, the default.
assert.equal(parseAppearance(null), 'light');
assert.equal(parseAppearance(undefined), 'light');
assert.equal(parseAppearance(''), 'light');
assert.equal(parseAppearance('Dark'), 'light', 'case matters: only exact saved values count');
assert.equal(parseAppearance('blue'), 'light');
assert.equal(parseAppearance(1), 'light');
assert.equal(parseAppearance({ a: 1 }), 'light');

// Native scheme for React Native 0.86.3: 'unspecified' follows the system.
assert.equal(nativeScheme('system'), 'unspecified');
assert.equal(nativeScheme('light'), 'light');
assert.equal(nativeScheme('dark'), 'dark');

console.log('appearance-pref checks passed');
