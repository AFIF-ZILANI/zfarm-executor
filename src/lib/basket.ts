/**
 * The counter sale's basket: what a manager has scanned and added for the sale being recorded, before Save.
 * Pure -- no network, no storage -- so every rule is testable. docs/superpowers/specs/2026-12-03-mobile-counter-sale-design.md.
 * Money is plain numbers rounded to the cent; the server does the real arithmetic on Save.
 */

import type { CounterDiscount, CounterSavePayload, CounterUnit } from './types';

export type Discount = CounterDiscount;

/** Scanned bottles of one item (a bottle at a time; `costs` lines up with `unit_ids`). */
export type QrLine = {
  kind: 'QR';
  item_id: string;
  item_name: string;
  unit_ids: string[];
  costs: number[];
  unit_price: number | null;
  discount: Discount | null;
  last_price: number | null;
  /** Saved without a price, priced on the sale later (optional: baskets stored before it have none). */
  price_later?: boolean;
};

/** Bought stock added by hand, in the unit it is sold in. */
export type StockLine = {
  kind: 'STOCK';
  item_id: string;
  item_name: string;
  unit: string;
  quantity: number;
  cost_per_unit: number | null;
  unit_price: number | null;
  discount: Discount | null;
  price_later?: boolean;
};

export type Line = QrLine | StockLine;
export type Basket = {
  warehouse_id: string | null;
  lines: Line[];
  bill_discount: Discount | null;
  /** The Save request's client_key. It lives with the basket (not the checkout screen), so if a Save's response is
   *  lost and the manager comes back, saving again is the same Save: the server returns the bill it already made
   *  instead of selling twice. Gone with the basket once the sale is saved or discarded. */
  save_key: string | null;
};

export const emptyBasket = (): Basket => ({ warehouse_id: null, lines: [], bill_discount: null, save_key: null });

/** Gives the basket its Save key if it has none yet; an existing key is kept. */
export const withSaveKey = (b: Basket, make: () => string): Basket => (b.save_key ? b : { ...b, save_key: make() });

/** The warehouse is chosen once: stock already in the basket was checked against it, and Save takes all of the
 *  basket's stock from the one warehouse. */
export const canChangeWarehouse = (b: Basket): boolean => !b.lines.some((l) => l.kind === 'STOCK');

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const num = (s: string) => Number(s);

export const lineKey = (l: Line): string => (l.kind === 'QR' ? `qr:${l.item_id}` : `stock:${l.item_id}:${l.unit}`);

export const lineQuantity = (l: Line): number => (l.kind === 'QR' ? l.unit_ids.length : l.quantity);

const replace = (b: Basket, key: string, fn: (l: Line) => Line): Basket => ({
  ...b,
  lines: b.lines.map((l) => (lineKey(l) === key ? fn(l) : l)),
});

/** A scanned bottle joins its item's line. `firstOfItem` is true when it opened that line, which is when the
 *  price pop-up shows. A bottle already in the basket is ignored. */
export function addBottle(b: Basket, u: CounterUnit): { basket: Basket; firstOfItem: boolean } {
  const key = `qr:${u.item_id}`;
  const existing = b.lines.find((l): l is QrLine => l.kind === 'QR' && lineKey(l) === key);
  if (!existing) {
    const line: QrLine = {
      kind: 'QR',
      item_id: u.item_id,
      item_name: u.item_name,
      unit_ids: [u.id],
      costs: [num(u.cost)],
      unit_price: null,
      discount: null,
      last_price: u.last_price ? num(u.last_price.unit_price) : null,
    };
    return { basket: { ...b, lines: [...b.lines, line] }, firstOfItem: true };
  }
  if (existing.unit_ids.includes(u.id)) return { basket: b, firstOfItem: false };
  const basket = replace(b, key, (l) => {
    const q = l as QrLine;
    return { ...q, unit_ids: [...q.unit_ids, u.id], costs: [...q.costs, num(u.cost)] };
  });
  return { basket, firstOfItem: false };
}

/** Stock added by hand; the same item in the same unit adds to its quantity. */
export function addStockLine(b: Basket, l: Omit<StockLine, 'kind'>): Basket {
  const line: StockLine = { kind: 'STOCK', ...l };
  const key = lineKey(line);
  if (!b.lines.some((x) => lineKey(x) === key)) return { ...b, lines: [...b.lines, line] };
  return replace(b, key, (x) => {
    const s = x as StockLine;
    return { ...s, quantity: s.quantity + l.quantity, cost_per_unit: l.cost_per_unit };
  });
}

export const setPrice = (b: Basket, key: string, unit_price: number | null, discount: Discount | null): Basket =>
  replace(b, key, (l) => ({ ...l, unit_price, discount, price_later: false }));

/** "Price later": the line is saved without a price and priced on the sale afterwards
 *  (docs/superpowers/specs/2026-12-25-price-later-sales-design.md). */
export const setPriceLater = (b: Basket, key: string): Basket =>
  replace(b, key, (l) => ({ ...l, unit_price: null, discount: null, price_later: true }));

/** Has a price, or was left to price later: either way nothing more is needed before checkout. */
export const lineSettled = (l: Line): boolean => l.unit_price !== null || l.price_later === true;

export const laterCount = (b: Basket): number => b.lines.filter((l) => l.unit_price === null && l.price_later).length;

export const removeLine = (b: Basket, key: string): Basket => ({
  ...b,
  lines: b.lines.filter((l) => lineKey(l) !== key),
});

/** Take these bottles out of the basket (Save refused them); a line left with none goes too. */
export function removeBottles(b: Basket, ids: string[]): Basket {
  if (ids.length === 0) return b;
  const lines = b.lines.flatMap((l): Line[] => {
    if (l.kind === 'STOCK') return [l];
    const keep = l.unit_ids.map((id, i) => ({ id, cost: l.costs[i] ?? 0 })).filter((x) => !ids.includes(x.id));
    return keep.length === 0 ? [] : [{ ...l, unit_ids: keep.map((x) => x.id), costs: keep.map((x) => x.cost) }];
  });
  return { ...b, lines };
}

/** The bottle ids a refused Save names (`extensions.bottles[].id`); anything else gives none. */
export function refusedBottleIds(extensions: unknown): string[] {
  const bottles = (extensions as { bottles?: unknown } | undefined)?.bottles;
  if (!Array.isArray(bottles)) return [];
  return bottles.flatMap((x) => (x && typeof (x as { id?: unknown }).id === 'string' ? [(x as { id: string }).id] : []));
}

const off = (gross: number, d: Discount | null) =>
  d === null ? 0 : d.type === 'FLAT' ? d.value : (gross * d.value) / 100;

/** What `quantity` at `price` comes to after the line's own discount (never below zero). The price sheet uses this
 *  before a line exists. */
export function netOf(quantity: number, price: number, discount: Discount | null): number {
  const gross = quantity * price;
  return r2(Math.max(0, gross - off(gross, discount)));
}

/** Quantity times price less the line's own discount; null while the line has no price. */
export const lineNet = (l: Line): number | null =>
  l.unit_price === null ? null : netOf(lineQuantity(l), l.unit_price, l.discount);

/** What one unit cost: the mean of the bottles' costs for QR (they may come from different lots). */
export function avgCost(l: Line): number | null {
  if (l.kind === 'STOCK') return l.cost_per_unit;
  return l.costs.length ? r2(l.costs.reduce((a, c) => a + c, 0) / l.costs.length) : null;
}

/** The price per unit after the line's discount is at or under what it cost: warns, never blocks. */
export function belowCost(l: Line): boolean {
  const net = lineNet(l);
  const cost = avgCost(l);
  if (net === null || cost === null) return false;
  return r2(net / lineQuantity(l)) <= cost;
}

/** subtotal = before any discount; discount = line + bill discounts; total = what the customer owes.
 *  `later` = lines left to price later: then total is the priced lines only and there is no bill discount.
 *  Null while the basket is empty or a line is neither priced nor left for later. */
export function billTotals(b: Basket): { subtotal: number; discount: number; total: number; later: number } | null {
  if (b.lines.length === 0 || !b.lines.every(lineSettled)) return null;
  const later = laterCount(b);
  let subtotal = 0;
  let nets = 0;
  for (const l of b.lines) {
    if (l.unit_price === null) continue;
    subtotal += lineQuantity(l) * l.unit_price;
    nets += lineNet(l) ?? 0;
  }
  const total = r2(Math.max(0, nets - (later ? 0 : off(nets, b.bill_discount))));
  return { subtotal: r2(subtotal), discount: r2(subtotal - total), total, later };
}

/** Why Save can't go yet, or ok. `paid` is null until the manager has typed an amount or tapped None. */
export function readyToSave(
  b: Basket,
  paid: number | null,
  customerId: string | null,
): { ok: true } | { ok: false; reason: string } {
  if (b.lines.length === 0) return { ok: false, reason: 'Add something to sell' };
  const totals = billTotals(b);
  if (!totals) return { ok: false, reason: 'Set a price for every item, or choose Price later' };
  if (paid === null) return { ok: false, reason: 'Enter the amount paid (or tap None)' };
  // Priced later: the bill isn't known, so any money now is the customer's advance -- and someone must owe it.
  if (totals.later > 0) {
    if (!customerId) return { ok: false, reason: 'Choose the customer — this sale is priced later' };
    return { ok: true };
  }
  if (r2(paid) > totals.total) return { ok: false, reason: 'Paid is more than the bill' };
  if (r2(paid) < totals.total && !customerId) {
    return { ok: false, reason: 'Choose the customer — something is still due' };
  }
  return { ok: true };
}

/** The line's price fields: price and discount, or none at all for a line left to price later. */
const priced = (l: Line): { unit_price?: number; discount?: Discount } => {
  if (l.unit_price === null) {
    if (l.price_later) return {};
    throw new Error(`${l.item_name} has no price`);
  }
  return { unit_price: l.unit_price, ...(l.discount && { discount: l.discount }) };
};

/** The POST /counter/sales body. Leaves out what isn't set; throws if a line is unpriced (the UI never gets here). */
export function toSavePayload(
  b: Basket,
  f: {
    client_key: string;
    sale_date: string;
    customer_id: string | null;
    paid_amount: number;
    paid_to_instrument_id: string | null;
    note: string | null;
  },
): CounterSavePayload {
  const qr = b.lines.filter((l): l is QrLine => l.kind === 'QR');
  const stock = b.lines.filter((l): l is StockLine => l.kind === 'STOCK');
  return {
    client_key: f.client_key,
    sale_date: f.sale_date,
    ...(f.customer_id && { customer_id: f.customer_id }),
    ...(stock.length > 0 && b.warehouse_id && { warehouse_id: b.warehouse_id }),
    qr_lines: qr.map((l) => ({ item_id: l.item_id, ...priced(l), stock_unit_ids: l.unit_ids })),
    stock_lines: stock.map((l) => ({ item_id: l.item_id, unit: l.unit, quantity: l.quantity, ...priced(l) })),
    ...(b.bill_discount && laterCount(b) === 0 && { discount: b.bill_discount }),
    paid_amount: f.paid_amount,
    ...(f.paid_to_instrument_id && { paid_to_instrument_id: f.paid_to_instrument_id }),
    ...(f.note && { note: f.note }),
  };
}

/** One basket per signed-in person: another manager on the same phone never sees it. */
export const basketStorageKey = (employeeId: string) => `fms:basket:${employeeId}`;

export const serializeBasket = (b: Basket): string => JSON.stringify(b);

/** Anything unreadable (nothing stored, an old shape, garbage) is an empty basket, never a crash. */
export function parseBasket(raw: string | null): Basket {
  if (!raw) return emptyBasket();
  try {
    const v = JSON.parse(raw) as Partial<Basket> | null;
    if (!v || !Array.isArray(v.lines)) return emptyBasket();
    return {
      warehouse_id: v.warehouse_id ?? null,
      lines: v.lines,
      bill_discount: v.bill_discount ?? null,
      save_key: v.save_key ?? null,
    };
  } catch {
    return emptyBasket();
  }
}
