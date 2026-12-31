import { useState } from 'react';
import { PickerField } from '@/components/ui/picker-field';
import { useGetAllPages } from '@/lib/api';
import { buildHouseLines, filterHouses } from '@/lib/houses-summary';
import { useAllBalances } from '@/lib/queries';
import type { House } from '@/lib/types';

const HOUSES_KEY = ['houses', 'active'];

/** Every active house, every page: one page of 100 left the rest out of the picker and the Houses totals. */
export function useHouseOptions() {
  return useGetAllPages<House>('/houses?is_active=true', HOUSES_KEY);
}

/**
 * Resolves a `?house_id=` deep-link param (docs/PRD.md's "context carries
 * through") to the full House object every picker needs, once the shared
 * houses query has loaded.
 *
 * Derived during render rather than synced in an effect: the prefill is a
 * pure function of (param, loaded data), and an effect would fire a second
 * render pass every time the query resolves. Once the user picks for
 * themselves their choice wins, including clearing it back to nothing.
 */
export function usePrefillHouse(houseIdParam: string | undefined) {
  const { data } = useHouseOptions();
  const [chosen, setChosen] = useState<House | null>(null);
  const [hasChosen, setHasChosen] = useState(false);

  const prefilled = data?.results.find((h) => h.id === houseIdParam) ?? null;
  const house = hasChosen ? chosen : prefilled;

  const setHouse = (next: House | null) => {
    setHasChosen(true);
    setChosen(next);
  };

  return [house, setHouse] as const;
}

type HousePickerProps = {
  value: House | null;
  onChange: (house: House) => void;
  error?: string;
  /** Overrides the "House" eyebrow — the transfer form needs "To". */
  label?: string;
  /** For a form about the birds themselves: a house with none in it can't be logged, so it isn't offered. */
  withBirds?: boolean;
};

export function HousePicker({ value, onChange, error, label = 'House', withBirds = false }: HousePickerProps) {
  const { data, isLoading, isError, refetch } = useHouseOptions();
  const balancesQ = useAllBalances();
  const balances = balancesQ.data?.results;
  const lines = buildHouseLines(data?.results ?? [], balances ?? []);
  const birds = new Map(lines.map((l) => [l.house.id, l.balance?.quantity ?? 0]));
  // Counts that didn't load are not "no birds": then every house is offered, without a count.
  const shown = withBirds && balances ? filterHouses(lines, 'RUNNING') : lines;

  return (
    <PickerField
      label={label}
      value={value}
      options={shown.map((l) => l.house)}
      getKey={(h) => h.id}
      getLabel={(h) => h.name}
      getSubLabel={(h) => {
        if (!balances) return undefined;
        const n = birds.get(h.id) ?? 0;
        return n > 0 ? `${n.toLocaleString()} ${n === 1 ? 'bird' : 'birds'}` : 'Empty';
      }}
      onChange={onChange}
      loading={isLoading || balancesQ.isLoading}
      onRetry={isError && !data ? () => void refetch() : undefined}
      error={error}
      emptyLabel={withBirds && data?.results.length ? 'No house has birds right now.' : 'No active houses.'}
    />
  );
}
