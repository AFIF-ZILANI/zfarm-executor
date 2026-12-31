import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';

import { SheetModal } from '@/components/price-sheet';
import { Button } from '@/components/ui/button';
import { useErrorField } from '@/components/ui/field-error';
import { Icon } from '@/components/ui/icon';
import { TextField } from '@/components/ui/text-field';
import { AppText } from '@/components/ui/text';
import { MinTouchTarget, Radius, Size, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { ApiError, apiFetch, useGetData } from '@/lib/api';
import { formatMoney, parseMoney } from '@/lib/format';
import type { CounterCustomer } from '@/lib/types';

type Props = {
  value: CounterCustomer | null;
  onChange: (c: CounterCustomer | null) => void;
  error?: string;
};

const owes = (c: CounterCustomer) => (parseMoney(c.owed) > 0 ? ` · owes ${formatMoney(c.owed)}` : '');

/** Find a customer by name or mobile, or make a new one on the spot. Searches the server as you type. */
export function CustomerPicker({ value, onChange, error }: Props) {
  const theme = useTheme();
  const queryClient = useQueryClient();
  const wrap = useErrorField(error);
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [form, setForm] = useState({ name: '', mobile: '', address: '', company: '' });
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setSearch(query.trim()), 300);
    return () => clearTimeout(t);
  }, [query]);

  const list = useGetData<CounterCustomer[]>(
    `/counter/customers?search=${encodeURIComponent(search)}`,
    ['counter-customers', search],
    { enabled: open },
  );

  const close = () => {
    setOpen(false);
    setCreating(false);
    setProblem(null);
  };

  const create = async () => {
    setSaving(true);
    setProblem(null);
    try {
      const made = await apiFetch<CounterCustomer>('/counter/customers', {
        method: 'POST',
        body: JSON.stringify({
          name: form.name.trim(),
          mobile: form.mobile.trim(),
          ...(form.address.trim() && { address: form.address.trim() }),
          ...(form.company.trim() && { company: form.company.trim() }),
        }),
      });
      void queryClient.invalidateQueries({ queryKey: ['counter-customers'] });
      onChange(made);
      setForm({ name: '', mobile: '', address: '', company: '' });
      close();
    } catch (err) {
      setProblem(err instanceof ApiError ? err.message : "Couldn't save the customer.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <View ref={wrap} style={styles.wrap}>
      <AppText variant="eyebrow" color="muted">
        Customer
      </AppText>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={value ? `Customer ${value.name}` : 'Choose a customer'}
        style={[
          styles.field,
          { backgroundColor: theme.field, borderColor: error ? theme.critical : theme.line },
        ]}
      >
        <View style={styles.flex}>
          <AppText variant="body" color={value ? 'ink' : 'muted'} numberOfLines={1}>
            {value ? value.name : 'Walk-in (no customer)'}
          </AppText>
          {value ? (
            <AppText variant="caption" color="muted" numberOfLines={1}>
              {value.mobile}
              {owes(value)}
            </AppText>
          ) : null}
        </View>
        {value ? (
          <Pressable onPress={() => onChange(null)} accessibilityRole="button" accessibilityLabel="Clear customer" hitSlop={12}>
            <Icon name="x" size={20} color="muted" />
          </Pressable>
        ) : (
          <Icon name="chevron-down" size={20} color="muted" />
        )}
      </Pressable>
      {error ? (
        <AppText variant="caption" color="critical">
          {error}
        </AppText>
      ) : null}

      <SheetModal visible={open} onClose={close}>
        {creating ? (
          <View style={styles.sheet}>
            <AppText variant="h2">New customer</AppText>
            <TextField label="Name" value={form.name} onChangeText={(name) => setForm((f) => ({ ...f, name }))} autoFocus />
            <TextField
              label="Mobile"
              value={form.mobile}
              onChangeText={(mobile) => setForm((f) => ({ ...f, mobile }))}
              keyboardType="phone-pad"
            />
            <TextField label="Address (optional)" value={form.address} onChangeText={(address) => setForm((f) => ({ ...f, address }))} />
            <TextField label="Company (optional)" value={form.company} onChangeText={(company) => setForm((f) => ({ ...f, company }))} />
            {problem ? (
              <AppText variant="caption" color="critical">
                {problem}
              </AppText>
            ) : null}
            <Button
              label="Save customer"
              onPress={() => void create()}
              loading={saving}
              disabled={form.name.trim().length === 0 || form.mobile.trim().length < 6}
            />
            <Button variant="ghost" label="Back to search" onPress={() => setCreating(false)} block />
          </View>
        ) : (
          <View style={styles.sheet}>
            <AppText variant="h2">Customer</AppText>
            <TextField
              label="Search"
              hideLabel
              placeholder="Search by name or mobile"
              value={query}
              onChangeText={setQuery}
              autoCorrect={false}
            />
            <Button
              variant="secondary"
              label="New customer"
              icon="plus"
              block
              onPress={() => {
                setForm((f) => ({ ...f, name: query.trim() }));
                setCreating(true);
              }}
            />
            {list.isLoading ? (
              <ActivityIndicator color={theme.muted} />
            ) : list.isError ? (
              <Button variant="secondary" label="Couldn't load. Try again" onPress={() => void list.refetch()} />
            ) : (list.data ?? []).length === 0 ? (
              <AppText variant="body" color="muted">
                No customer found.
              </AppText>
            ) : (
              <View>
                {(list.data ?? []).map((c, i) => (
                  <Pressable
                    key={c.id}
                    onPress={() => {
                      onChange(c);
                      close();
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`${c.name}, ${c.mobile}`}
                    style={({ pressed }) => [
                      styles.row,
                      i > 0 && { borderTopWidth: 1, borderColor: theme.line },
                      pressed && { backgroundColor: theme.surfaceAlt },
                    ]}
                  >
                    <AppText variant="body" numberOfLines={1} style={styles.flex}>
                      {c.name}
                    </AppText>
                    <AppText variant="caption" color="muted" numberOfLines={1}>
                      {c.mobile}
                      {owes(c)}
                    </AppText>
                  </Pressable>
                ))}
              </View>
            )}
          </View>
        )}
      </SheetModal>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  wrap: { gap: Spacing.xs },
  field: {
    minHeight: Size.input,
    borderWidth: 1,
    borderRadius: Radius.control,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  sheet: { gap: Spacing.md },
  row: { minHeight: MinTouchTarget, flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.sm },
});
