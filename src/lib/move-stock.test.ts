/** Move supplies rules. Run: `bun src/lib/move-stock.test.ts`. */

import assert from 'node:assert/strict';

import { isTooMuch, moveProblems, route, type Place } from './move-stock';

const main: Place = { type: 'WAREHOUSE', id: 'w1', name: 'Main' };
const spare: Place = { type: 'WAREHOUSE', id: 'w2', name: 'Spare' };
const h1: Place = { type: 'HOUSE', id: 'h1', name: 'House 1' };
const h2: Place = { type: 'HOUSE', id: 'h2', name: 'House 2' };
const places = [main, spare, h1, h2];
const holds = (m: Record<string, number>) => (p: Place) => m[p.id] ?? 0;
const base = { places, from: null, to: null, house: null };

// Nothing chosen yet: starts at the warehouse, with nowhere to go picked for them.
let r = route({ ...base, balanceAt: () => null });
assert.equal(r.source, main);
assert.equal(r.dest, null);
assert.equal(r.sources.length, 4);

// Only places that hold the item can send it, and a warehouse can't send to a warehouse.
r = route({ ...base, balanceAt: holds({ w2: 10, h1: 5 }) });
assert.deepEqual(r.sources, [spare, h1]);
assert.equal(r.source, spare);
assert.deepEqual(r.targets, [h1, h2]);

// Opened from a house that has it: a return to the warehouse. From one that has none: a delivery to it.
r = route({ ...base, house: h1, balanceAt: holds({ w1: 10, h1: 5 }) });
assert.deepEqual([r.source, r.dest], [h1, main]);
r = route({ ...base, house: h1, balanceAt: holds({ w1: 10 }) });
assert.deepEqual([r.source, r.dest], [main, h1]);

// A pick is kept while it is possible and dropped when it isn't: the receiver can't also be the sender.
r = route({ ...base, from: h1, to: h2, balanceAt: holds({ w1: 10, h1: 5 }) });
assert.deepEqual([r.source, r.dest], [h1, h2]);
r = route({ ...base, from: h1, to: h1, balanceAt: holds({ h1: 5 }) });
assert.equal(r.dest, null);
r = route({ ...base, from: h2, balanceAt: holds({ w1: 10 }) });
assert.equal(r.source, main, 'a place without the new item stops being the sender');

// Two houses hold it and nothing says which: asked, not guessed.
assert.equal(route({ ...base, balanceAt: holds({ h1: 5, h2: 5 }) }).source, null);

const ok = { item: true, source: main, dest: h1, quantity: 50, onHand: 100, onHandText: '2 Bag' };
assert.deepEqual(moveProblems(ok), {});
assert.deepEqual(Object.keys(moveProblems({ ...ok, item: false, dest: null, quantity: NaN })), ['item', 'to', 'quantity']);
assert.equal(moveProblems({ ...ok, quantity: 150 }).quantity, 'Main only has 2 Bag.');
assert.equal(isTooMuch(100, 100), false, 'moving all of it is fine');
assert.equal(isTooMuch(0.1 + 0.2, 0.3), false);
assert.equal(isTooMuch(5, null), false);

console.log('move-stock: ok');
