import { PickerField } from '@/components/ui/picker-field';
import { useGetAllPages } from '@/lib/api';
import { humanise } from '@/lib/profile-format';
import type { Item } from '@/lib/types';

type ItemPickerProps = {
  label?: string;
  value: Item | null;
  onChange: (item: Item) => void;
  /** Filters to Item.is_unit_tracked -- see server/src/services/stock-unit.service.ts's
   *  bind() gate. Consumption (docs/PRD.md §6.8) wants false (no QR in v1);
   *  Receive stock (§6.18) wants true. Omit for an unfiltered list. */
  unitTracked?: boolean;
  /** ItemCategory.code, e.g. "FEED" -- used by the feeding program screen. */
  category?: string;
  error?: string;
  placeholder?: string;
  /** For an optional use: shows a × that puts it back to nothing. */
  onClear?: () => void;
  /** Narrows the list on the phone, e.g. to what is in stock. */
  filter?: (item: Item) => boolean;
  /** Set while whatever `filter` reads is still loading. */
  filterLoading?: boolean;
  /** Set when whatever `filter` reads failed to load: the empty list is a failure, not "nothing". */
  onFilterRetry?: () => void;
  emptyLabel?: string;
};

export function ItemPicker({
  label = 'Item',
  value,
  onChange,
  unitTracked,
  category,
  error,
  placeholder,
  onClear,
  filter,
  filterLoading,
  onFilterRetry,
  emptyLabel = 'No items found.',
}: ItemPickerProps) {
  // Every page, not just the first 100: the picker's search filters what is loaded here.
  const params = new URLSearchParams({ is_active: 'true' });
  if (unitTracked !== undefined) params.set('is_unit_tracked', String(unitTracked));
  if (category !== undefined) params.set('category', category);

  const { data, isLoading, isError, refetch } = useGetAllPages<Item>(`/items?${params.toString()}`, [
    'items',
    unitTracked ?? 'all',
    category ?? 'all',
  ]);

  return (
    <PickerField
      label={label}
      value={value}
      options={filter ? (data?.results ?? []).filter(filter) : (data?.results ?? [])}
      getKey={(i) => i.id}
      getLabel={(i) => i.name}
      getSubLabel={(i) => humanise(i.category)}
      onChange={onChange}
      loading={isLoading || !!filterLoading}
      onRetry={isError && !data ? () => void refetch() : onFilterRetry}
      error={error}
      onClear={onClear}
      placeholder={placeholder}
      emptyLabel={emptyLabel}
    />
  );
}
