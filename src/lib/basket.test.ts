/** Run: `bun src/lib/basket.test.ts`. */

import assert from 'node:assert/strict';

import {
  addBottle,
  addStockLine,
  avgCost,
  basketStorageKey,
  belowCost,
  billTotals,
  canChangeWarehouse,
  emptyBasket,
  lineKey,
  lineNet,
  netOf,
  lineQuantity,
  parseBasket,
  readyToSave,
  refusedBottleIds,
  removeBottles,
  removeLine,
  serializeBasket,
  setPrice,
  setPriceLater,
  lineSettled,
  laterCount,
  toSavePayload,
  withSaveKey,
  type Basket,
  type QrLine,
  type StockLine,
} from './basket';
import type { CounterUnit } from './types';

const unit = (over: Partial<CounterUnit> = {}): CounterUnit => ({
  id: crypto.randomUUID(),
  status: 'BOUND',
  item_id: 'colli',
  item_name: 'Colli',
  unit: 'LITER',
  size: '1',
  cost: '100.00',
  last_price: null,
  ...over,
});
const qrLine = (b: Basket, i = 0) => b.lines[i] as QrLine;
const stock = (over: Partial<Omit<StockLine, 'kind'>> = {}): Omit<StockLine, 'kind'> => ({
  item_id: 'feed',
  item_name: 'Feed',
  unit: 'BAG',
  quantity: 2,
  cost_per_unit: 900,
  unit_price: null,
  discount: null,
  ...over,
});

// ── bottles join a line per item; the first of an item says so ──
{
  const a = unit();
  const first = addBottle(emptyBasket(), a);
  assert.equal(first.firstOfItem, true);
  const second = addBottle(first.basket, unit());
  assert.equal(second.firstOfItem, false);
  assert.equal(second.basket.lines.length, 1);
  assert.equal(qrLine(second.basket).unit_ids.length, 2);
  assert.equal(lineQuantity(qrLine(second.basket)), 2);
  // The same bottle again counts once, and is not "first of item" either.
  const again = addBottle(second.basket, a);
  assert.equal(qrLine(again.basket).unit_ids.length, 2);
  assert.equal(again.firstOfItem, false);
  // Another item is its own line, and the last price carries over as a number.
  const other = addBottle(again.basket, unit({ item_id: 'amino', item_name: 'Amino', last_price: { unit_price: '1200.00', unit: null } }));
  assert.equal(other.firstOfItem, true);
  assert.equal(other.basket.lines.length, 2);
  assert.equal(qrLine(other.basket, 1).last_price, 1200);
  assert.equal(lineKey(qrLine(other.basket)), 'qr:colli');
}

// ── stock lines merge by item and unit; price, discount, remove ──
{
  let b = addStockLine(emptyBasket(), stock());
  b = addStockLine(b, stock({ quantity: 3 }));
  assert.equal(b.lines.length, 1);
  assert.equal(lineQuantity(b.lines[0]!), 5);
  assert.equal(lineKey(b.lines[0]!), 'stock:feed:BAG');
  b = addStockLine(b, stock({ unit: 'KG', quantity: 1 }));
  assert.equal(b.lines.length, 2);
  b = setPrice(b, 'stock:feed:BAG', 1000, { type: 'FLAT', value: 100 });
  assert.equal(lineNet(b.lines[0]!), 4900); // 5 x 1000 - 100
  b = removeLine(b, 'stock:feed:KG');
  assert.deepEqual(b.lines.map(lineKey), ['stock:feed:BAG']);
}

// ── line net, cost, below-cost ──
{
  const base = addBottle(emptyBasket(), unit({ cost: '1260.00' })).basket;
  const line = (price: number | null, d: Parameters<typeof setPrice>[3] = null) => qrLine(setPrice(base, 'qr:colli', price, d));
  assert.equal(lineNet(line(null)), null);
  assert.equal(avgCost(line(1300)), 1260);
  assert.equal(belowCost(line(1300)), false);
  assert.equal(belowCost(line(1260)), true); // at cost counts as below
  assert.equal(belowCost(line(1300, { type: 'PERCENT', value: 10 })), true); // 1170 after the discount
  assert.equal(belowCost(line(null)), false); // no price yet: nothing to warn about
  // Two bottles from different lots: the row shows their average.
  const mixed = addBottle(addBottle(emptyBasket(), unit({ cost: '100.00' })).basket, unit({ cost: '200.00' })).basket;
  assert.equal(avgCost(qrLine(mixed)), 150);
  // Money is rounded to the cent.
  assert.equal(lineNet(qrLine(setPrice(base, 'qr:colli', 33.333, { type: 'PERCENT', value: 10 }))), 30);
  const two = setPrice(addBottle(base, unit()).basket, 'qr:colli', 1300, null);
  assert.equal(lineNet(qrLine(two)), 2600);
  assert.equal(lineNet(qrLine(setPrice(two, 'qr:colli', 1300, { type: 'FLAT', value: 100 }))), 2500);
  assert.equal(lineNet(qrLine(setPrice(two, 'qr:colli', 1300, { type: 'PERCENT', value: 10 }))), 2340);
}

// ── bill totals ──
{
  let b = addBottle(addBottle(emptyBasket(), unit()).basket, unit()).basket;
  assert.equal(billTotals(b), null); // unpriced
  assert.equal(billTotals(emptyBasket()), null); // nothing in it
  b = setPrice(b, 'qr:colli', 1300, null);
  assert.deepEqual(billTotals(b), { subtotal: 2600, discount: 0, total: 2600, later: 0 });
  b = { ...b, bill_discount: { type: 'PERCENT', value: 5 } };
  assert.deepEqual(billTotals(b), { subtotal: 2600, discount: 130, total: 2470, later: 0 });
  b = { ...b, bill_discount: { type: 'FLAT', value: 100 } };
  assert.deepEqual(billTotals(b), { subtotal: 2600, discount: 100, total: 2500, later: 0 });
}

// ── what blocks Save, in order ──
{
  const empty = emptyBasket();
  assert.deepEqual(readyToSave(empty, 0, null), { ok: false, reason: 'Add something to sell' });
  let b = addBottle(empty, unit()).basket;
  assert.deepEqual(readyToSave(b, 0, null), { ok: false, reason: 'Set a price for every item, or choose Price later' });
  b = setPrice(b, 'qr:colli', 1000, null);
  assert.deepEqual(readyToSave(b, null, null), { ok: false, reason: 'Enter the amount paid (or tap None)' });
  assert.deepEqual(readyToSave(b, 1001, 'c1'), { ok: false, reason: 'Paid is more than the bill' });
  assert.deepEqual(readyToSave(b, 400, null), { ok: false, reason: 'Choose the customer — something is still due' });
  assert.deepEqual(readyToSave(b, 0, null), { ok: false, reason: 'Choose the customer — something is still due' });
  assert.deepEqual(readyToSave(b, 400, 'c1'), { ok: true });
  assert.deepEqual(readyToSave(b, 1000, null), { ok: true }); // paid in full: the customer is optional
}

// ── the save payload groups lines and leaves out what isn't set ──
{
  const a = unit();
  let b = addBottle(addBottle(emptyBasket(), a).basket, unit()).basket;
  b = setPrice(b, 'qr:colli', 1300, { type: 'FLAT', value: 50 });
  b = { ...b, warehouse_id: 'wh1' };
  b = addStockLine(b, stock({ quantity: 2 }));
  b = setPrice(b, 'stock:feed:BAG', 950, null);
  const base = { client_key: 'k1', sale_date: '2026-12-03', customer_id: null, paid_amount: 2000, paid_to_instrument_id: 'acc1', note: null };
  const payload = toSavePayload(b, base);
  assert.deepEqual(payload.qr_lines, [
    { item_id: 'colli', unit_price: 1300, discount: { type: 'FLAT', value: 50 }, stock_unit_ids: qrLine(b).unit_ids },
  ]);
  assert.deepEqual(payload.stock_lines, [{ item_id: 'feed', unit: 'BAG', quantity: 2, unit_price: 950 }]);
  assert.equal(payload.warehouse_id, 'wh1');
  assert.equal('customer_id' in payload, false);
  assert.equal('note' in payload, false);
  assert.equal('discount' in payload, false);
  assert.equal(payload.paid_to_instrument_id, 'acc1');
  const withMore = toSavePayload({ ...b, bill_discount: { type: 'PERCENT', value: 5 } }, { ...base, customer_id: 'c1', note: 'cash' });
  assert.equal(withMore.customer_id, 'c1');
  assert.equal(withMore.note, 'cash');
  assert.deepEqual(withMore.discount, { type: 'PERCENT', value: 5 });
  // A QR-only basket sends no warehouse.
  const qrOnly = toSavePayload(addBottle(emptyBasket(), a).basket && setPrice(addBottle(emptyBasket(), a).basket, 'qr:colli', 10, null), base);
  assert.equal('warehouse_id' in qrOnly, false);
  // Saving an unpriced line is a bug, not a request.
  assert.throws(() => toSavePayload(addBottle(emptyBasket(), a).basket, base));
}

// ── kept on the phone, per person ──
{
  assert.notEqual(basketStorageKey('a'), basketStorageKey('b'));
  const b = setPrice(addBottle(emptyBasket(), unit()).basket, 'qr:colli', 1300, null);
  assert.deepEqual(parseBasket(serializeBasket(b)), b);
  assert.deepEqual(parseBasket('{nope'), emptyBasket());
  assert.deepEqual(parseBasket(null), emptyBasket());
  assert.deepEqual(parseBasket('{"lines":"x"}'), emptyBasket());
}

// ── the price sheet's own arithmetic, before a line exists ──
{
  assert.equal(netOf(2, 1300, null), 2600);
  assert.equal(netOf(2, 1300, { type: 'FLAT', value: 100 }), 2500);
  assert.equal(netOf(2, 1300, { type: 'PERCENT', value: 10 }), 2340);
  assert.equal(netOf(1, 100, { type: 'FLAT', value: 500 }), 0); // never negative
}

// ── Save refused some bottles: read which, and take them out ──
{
  const a = unit({ cost: '100.00' });
  const b = unit({ cost: '200.00' });
  const c = unit({ item_id: 'amino', item_name: 'Amino' });
  let basket = addBottle(addBottle(addBottle(emptyBasket(), a).basket, b).basket, c).basket;
  assert.deepEqual(refusedBottleIds({ bottles: [{ id: a.id, reason: 'Already sold' }, { id: 'zzz', reason: 'x' }] }), [a.id, 'zzz']);
  assert.deepEqual(refusedBottleIds(undefined), []);
  assert.deepEqual(refusedBottleIds({ bottles: 'nope' }), []);
  const without = removeBottles(basket, [a.id]);
  assert.deepEqual(qrLine(without).unit_ids, [b.id]);
  assert.deepEqual(qrLine(without).costs, [200]); // costs stay lined up with the bottles
  // A line left with no bottles goes; others stay.
  const gone = removeBottles(without, [b.id]);
  assert.deepEqual(gone.lines.map(lineKey), ['qr:amino']);
  assert.deepEqual(removeBottles(basket, []), basket);
}

// ── the Save key lives with the basket, so a retry after a lost response is the same Save ──
{
  assert.equal(emptyBasket().save_key, null);
  const keyed = withSaveKey(emptyBasket(), () => 'k1');
  assert.equal(keyed.save_key, 'k1');
  assert.equal(withSaveKey(keyed, () => 'k2').save_key, 'k1'); // kept across screens and retries
  assert.equal(parseBasket(serializeBasket(keyed)).save_key, 'k1'); // and across closing the app
  assert.equal(parseBasket('{"lines":[]}').save_key, null); // a basket stored before keys existed
  const edited = setPrice(addBottle(keyed, unit()).basket, 'qr:colli', 10, null);
  assert.equal(edited.save_key, 'k1'); // editing the basket doesn't change it
  assert.equal(removeBottles(edited, [qrLine(edited).unit_ids[0]!]).save_key, 'k1');
}

// ── the warehouse is fixed once stock is in the basket ──
{
  assert.equal(canChangeWarehouse(emptyBasket()), true);
  assert.equal(canChangeWarehouse(addBottle(emptyBasket(), unit()).basket), true); // QR lines don't use it
  const withStock = addStockLine({ ...emptyBasket(), warehouse_id: 'wh1' }, stock());
  assert.equal(canChangeWarehouse(withStock), false);
  assert.equal(canChangeWarehouse(removeLine(withStock, 'stock:feed:BAG')), true);
}

console.log('basket: ok');

// ── price later: saved without a price, the money is an advance, a customer is needed ──
{
  let b = addStockLine({ ...emptyBasket(), warehouse_id: 'wh1' }, stock());
  b = addBottle(b, unit()).basket;
  b = setPrice(b, 'qr:colli', 150, null);
  assert.equal(billTotals(b), null); // the feed line is neither priced nor left for later
  b = setPriceLater(b, 'stock:feed:BAG');
  assert.equal(lineSettled(b.lines[0]!), true);
  assert.equal(laterCount(b), 1);
  // Total is the priced part; a bill discount waits for the prices.
  b = { ...b, bill_discount: { type: 'FLAT', value: 10 } };
  assert.deepEqual(billTotals(b), { subtotal: 150, discount: 0, total: 150, later: 1 });
  assert.deepEqual(readyToSave(b, 0, null), { ok: false, reason: 'Choose the customer — this sale is priced later' });
  // Any amount is fine: it is the customer's advance, even more than the priced part.
  assert.deepEqual(readyToSave(b, 5000, 'c1'), { ok: true });
  const p = toSavePayload(b, {
    client_key: 'k',
    sale_date: '2026-12-25',
    customer_id: 'c1',
    paid_amount: 500,
    paid_to_instrument_id: 'acc',
    note: null,
  });
  assert.deepEqual(p.stock_lines, [{ item_id: 'feed', unit: 'BAG', quantity: 2 }]);
  assert.equal(p.qr_lines[0]!.unit_price, 150);
  assert.equal(p.discount, undefined);
  // Pricing the line again takes it out of "later".
  const repriced = setPrice(b, 'stock:feed:BAG', 1000, null);
  assert.equal(laterCount(repriced), 0);
  assert.equal(billTotals(repriced)!.total, 2140); // 150 + 2000, less the flat 10 now it applies
}

console.log('price later: ok');
