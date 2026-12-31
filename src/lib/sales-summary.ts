import type { CounterSaleRow } from '@/lib/types';

type Row = Pick<CounterSaleRow, 'total' | 'due' | 'status' | 'price_pending'>;

/** The figures over the recent sales. A cancelled sale counts for nothing; one still to price counts what is
 *  priced so far, and its due isn't known yet. */
export function salesTotals(rows: Row[]): { sold: number; due: number; toPrice: number } {
  const active = rows.filter((r) => r.status !== 'CANCELLED');
  const sum = (list: Row[], key: 'total' | 'due') =>
    Math.round(list.reduce((n, r) => n + Number(r[key]), 0) * 100) / 100;
  const priced = active.filter((r) => !r.price_pending);
  return { sold: sum(active, 'total'), due: sum(priced, 'due'), toPrice: active.length - priced.length };
}
