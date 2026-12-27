/** Run: `bun src/lib/error-message.test.ts`. */

import assert from 'node:assert/strict';

import { friendlyErrorMessage as say, friendlyFieldMessage } from './error-message';

// The server's generic messages become plain words.
assert.match(say({ status: 0, detail: 'x' }), /internet connection/);
assert.match(say({ status: 500, detail: 'An unexpected error occurred' }), /went wrong on the server/);
assert.equal(
  say({ status: 409, detail: 'batch_code already in use' }),
  'That batch code is already used by another record. Use a different one.',
);
assert.match(say({ status: 409, detail: 'field already in use' }), /already exists/);
assert.match(say({ status: 404, detail: 'PaymentInstrument not found' }), /^This farm account doesn't exist/);
assert.match(say({ status: 400, detail: 'purchase_item_id does not reference an existing record' }), /no longer exists/);
assert.match(say({ status: 429, detail: 'Too many requests' }), /Wait a minute/);
assert.match(say({ status: 401, detail: 'Authentication required' }), /session has ended/);
assert.match(say({ status: 403, detail: 'Insufficient permissions' }), /don't have permission/);
assert.equal(say({ status: 409, detail: "StockUnit is sold, it can't be disposed" }), "This pack is sold, it can't be disposed");
assert.equal(say({ status: 409, detail: 'Batch is not RUNNING' }), "Batch isn't running");

// A rejected form names the field.
assert.equal(
  say({ status: 400, detail: 'Validation failed', fields: { 'items.0.quantity': 'Expected number, received nan' } }),
  'Check the line 1 quantity: it must be a number.',
);
assert.equal(say({ status: 400, detail: 'Validation failed', fields: { house_id: 'Select a house' } }), 'House: Select a house');
assert.match(say({ status: 400, detail: 'Validation failed' }), /Check the form/);
assert.equal(friendlyFieldMessage('Required'), 'is required');

// Messages already written for people pass through, including the ones this app makes itself.
for (const [status, detail] of [
  [400, 'Only 3 bottles left in this lot.'],
  [401, 'Current password is wrong'],
  [403, 'Admins use the web dashboard, not this app.'],
  [409, 'This unit is already in use'],
  [409, 'Already sold.'],
  [503, 'The database took too long and nothing was saved -- try again'],
] as const)
  assert.equal(say({ status, detail }), detail);

console.log('error message checks passed');
