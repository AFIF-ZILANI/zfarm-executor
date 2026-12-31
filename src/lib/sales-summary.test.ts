/** Run: `bun src/lib/sales-summary.test.ts`. */

import assert from 'node:assert/strict';

import { salesTotals } from './sales-summary';

assert.deepEqual(salesTotals([]), { sold: 0, due: 0, toPrice: 0 });
assert.deepEqual(
  salesTotals([
    { total: '600.50', due: '100.25', status: 'ACTIVE' },
    { total: '400.10', due: '0', status: 'ACTIVE', price_pending: false },
    // Priced so far counts as sold; its due isn't known yet.
    { total: '50', due: '50', status: 'ACTIVE', price_pending: true },
    { total: '900', due: '900', status: 'CANCELLED' },
  ]),
  { sold: 1050.6, due: 100.25, toPrice: 1 },
);

console.log('sales summary: ok');
