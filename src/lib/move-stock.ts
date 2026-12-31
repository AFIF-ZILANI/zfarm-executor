/** Move supplies: which places can send and receive, and what still stops the move. Pure, so it can be tested. */

export type Place = { type: 'WAREHOUSE' | 'HOUSE'; id: string; name: string };

export const placeKey = (p: Place) => `${p.type}:${p.id}`;
const same = (a: Place, b: Place) => placeKey(a) === placeKey(b);

/**
 * Where it moves from and to, and what each side may be. Impossible choices are left out of the lists rather than
 * refused afterwards: a place without the item can't send it, and the server takes no warehouse-to-warehouse move.
 *
 * `from`/`to` are the person's own picks. Until they pick (or once a pick stops being possible), a house the screen
 * was opened from is the sender and a warehouse the receiver; if that house has none of the item, it is the receiver.
 */
export function route({
  places,
  from,
  to,
  house,
  balanceAt,
}: {
  places: Place[];
  from: Place | null;
  to: Place | null;
  /** The house the screen was opened from. */
  house: Place | null;
  /** What a place holds of the chosen item; null while no item is chosen. */
  balanceAt: (p: Place) => number | null;
}) {
  const sources = places.filter((p) => (balanceAt(p) ?? 1) > 0);
  const canSend = (p: Place | null | undefined) => (p ? (sources.find((s) => same(s, p)) ?? null) : null);
  const source =
    canSend(from) ??
    canSend(house) ??
    sources.find((p) => p.type === 'WAREHOUSE') ??
    (sources.length === 1 ? sources[0]! : null);

  const targets = places.filter(
    (p) => !source || (!same(p, source) && !(p.type === 'WAREHOUSE' && source.type === 'WAREHOUSE')),
  );
  const canReceive = (p: Place | null | undefined) => (p ? (targets.find((t) => same(t, p)) ?? null) : null);
  const dest =
    canReceive(to) ??
    (house ? (canReceive(house) ?? targets.find((p) => p.type === 'WAREHOUSE') ?? null) : null);

  return { sources, targets, source, dest };
}

export type MoveProblems = { item?: string; from?: string; to?: string; quantity?: string };

/** What is missing or wrong, each said at its own field. Empty means it can be moved. */
export function moveProblems({
  item,
  source,
  dest,
  quantity,
  onHand,
  onHandText,
}: {
  item: boolean;
  source: Place | null;
  dest: Place | null;
  /** In the item's base unit. */
  quantity: number;
  onHand: number | null;
  onHandText: string;
}): MoveProblems {
  const problems: MoveProblems = {};
  if (!item) problems.item = 'Pick what you are moving.';
  if (!source) problems.from = 'Pick where it is now.';
  if (!dest) problems.to = 'Pick where it goes.';
  if (!(quantity > 0)) problems.quantity = 'Enter how much to move.';
  else if (source && isTooMuch(quantity, onHand)) problems.quantity = `${source.name} only has ${onHandText}.`;
  return problems;
}

/** The server refuses more than the source holds, so it is caught here rather than as a failed sync. The hair of
 *  slack is for bag sums such as 0.1 + 0.2. */
export const isTooMuch = (quantity: number, onHand: number | null) => onHand !== null && quantity > onHand + 1e-6;
