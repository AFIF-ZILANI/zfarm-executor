import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router, type Href } from 'expo-router';
import * as Crypto from 'expo-crypto';
import { useQueryClient } from '@tanstack/react-query';

import { CustomerPicker } from '@/components/customer-picker';
import { MoneyRow } from '@/components/sale-parts';
import { Note } from '@/components/scan-parts';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { FormCard } from '@/components/ui/form-card';
import { useProblems } from '@/lib/use-problems';
import { FormScreen } from '@/components/ui/form-screen';
import { NumberField } from '@/components/ui/number-field';
import { ListCard } from '@/components/ui/page';
import { PickerField } from '@/components/ui/picker-field';
import { SegmentedToggle } from '@/components/ui/segmented-toggle';
import { TextField } from '@/components/ui/text-field';
import { AppText } from '@/components/ui/text';
import { Spacing } from '@/constants/theme';
import { ApiError, apiFetch, useGetData } from '@/lib/api';
import {
  billTotals,
  lineNet,
  readyToSave,
  refusedBottleIds,
  removeBottles,
  toSavePayload,
  withSaveKey,
} from '@/lib/basket';
import { useBasket } from '@/lib/basket-store';
import { farmDateString } from '@/lib/farm';
import { formatMoney } from '@/lib/format';
import type { CounterAccount, CounterCustomer, CounterSaleResult } from '@/lib/types';

type Kind = 'NONE' | 'FLAT' | 'PERCENT';

/** Customer, bill discount and payment, then Save: one request that writes the sale(s), takes the bottles out and
 *  records the money together, or saves nothing. docs/superpowers/specs/2026-12-03-mobile-counter-sale-design.md. */
export default function CheckoutScreen() {
  const queryClient = useQueryClient();
  const { basket, update, discard, ready: basketReady } = useBasket();
  // The basket's own Save key (made once, kept with the basket): if a response is lost, even after leaving this
  // screen, saving again returns the same bill instead of selling twice.
  useEffect(() => {
    if (basketReady && !basket.save_key) update((b) => withSaveKey(b, Crypto.randomUUID));
  }, [basketReady, basket.save_key, update]);

  const [customer, setCustomer] = useState<CounterCustomer | null>(null);
  const [kind, setKind] = useState<Kind>(basket.bill_discount?.type ?? 'NONE');
  const [off, setOff] = useState(basket.bill_discount ? String(basket.bill_discount.value) : '');
  const [paidText, setPaidText] = useState('');
  const [account, setAccount] = useState<CounterAccount | null>(null);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<{ message: string; bottleIds: string[] } | null>(null);

  const accounts = useGetData<CounterAccount[]>('/counter/accounts', ['counter-accounts']);
  const totals = billTotals(basket);

  const total = totals?.total ?? 0;
  const nets = basket.lines.reduce((sum, l) => sum + (lineNet(l) ?? 0), 0);
  const offNum = Number(off) || 0;
  const billError =
    kind === 'PERCENT' && offNum > 100
      ? "A percent can't be over 100."
      : kind === 'FLAT' && offNum > nets
        ? 'The discount is more than the bill.'
        : undefined;

  const paid = paidText.trim() === '' || Number.isNaN(Number(paidText)) ? null : Number(paidText);
  const ready = readyToSave(basket, paid, customer?.id ?? null);
  // Price later: the bill isn't known, so money now is the customer's advance and a customer is a must.
  const later = (totals?.later ?? 0) > 0;
  const due = paid === null || later ? null : Math.max(0, Math.round((total - paid) * 100) / 100);
  const customerMissing = !customer && (later || (paid !== null && paid < total));
  const customerError = later ? 'Choose the customer. This sale is priced later.' : 'Choose the customer. Something is still due.';
  const { shown, attempt, check } = useProblems({
    bill: billError,
    customer: customerMissing ? customerError : undefined,
    // What readyToSave refuses besides the customer is the amount: nothing entered, or more than the bill.
    paid: !ready.ok && !customerMissing ? `${ready.reason}.` : paid === null ? 'Enter the amount paid (or tap None).' : undefined,
    account: paid !== null && paid > 0 && !account ? 'Choose the account the money went into.' : undefined,
  });

  if (!totals) {
    return (
      <FormScreen title="Checkout" submit={{ label: 'Back to the sale', onPress: () => router.replace('/sales/new' as Href) }}>
        <ListCard>
          <EmptyState compact icon="shopping-bag" tint="surfaceAlt" title="Nothing to check out." body="Add and price the items first." />
        </ListCard>
      </FormScreen>
    );
  }

  const setDiscount = (nextKind: Kind, nextOff: string) => {
    setKind(nextKind);
    setOff(nextOff);
    const value = Number(nextOff) || 0;
    update((b) => ({ ...b, bill_discount: nextKind === 'NONE' || value <= 0 ? null : { type: nextKind, value } }));
  };

  const save = async () => {
    const key = basket.save_key;
    if (saving || !check() || paid === null || !key) return;
    setSaving(true);
    setFailure(null);
    try {
      const payload = toSavePayload(basket, {
        client_key: key,
        sale_date: farmDateString(new Date()),
        customer_id: customer?.id ?? null,
        paid_amount: paid,
        paid_to_instrument_id: paid > 0 ? (account?.id ?? null) : null,
        note: note.trim() || null,
      });
      const result = await apiFetch<CounterSaleResult>('/counter/sales', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      discard();
      for (const queryKey of [['sale-scans'], ['stock-units'], ['items'], ['counter-sales'], ['counter-customers'], ['counter-stock-items']]) {
        void queryClient.invalidateQueries({ queryKey });
      }
      const extra = later ? `&later=${totals.later}&advance=${paid}` : '';
      router.replace(`/sales/receipt?result=${encodeURIComponent(JSON.stringify(result))}${extra}` as Href);
    } catch (err) {
      setFailure(
        err instanceof ApiError
          ? { message: err.message, bottleIds: refusedBottleIds(err.extensions) }
          : { message: "Couldn't save. Check your connection and try again.", bottleIds: [] },
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormScreen
      title="Checkout"
      attempt={attempt}
      submit={{
        // The receipt that follows is the "saved".
        label: saving ? 'Saving…' : later ? 'Save sale, price later' : `Save sale, ${formatMoney(totals.total)}`,
        onPress: () => void save(),
        disabled: !basket.save_key,
        loading: saving,
      }}
    >
      <FormCard title="Bill" hint={`${basket.lines.length} ${basket.lines.length === 1 ? 'item' : 'items'}`}>
        <View style={styles.lines}>
          <MoneyRow label="Items" value={formatMoney(totals.subtotal)} />
          {totals.discount > 0 ? <MoneyRow label="Discounts" value={`−${formatMoney(totals.discount)}`} /> : null}
          <View style={styles.total}>
            <AppText variant="bodyStrong" style={styles.flex}>
              {later ? 'Priced so far' : 'Total'}
            </AppText>
            <AppText variant="figure">{formatMoney(totals.total)}</AppText>
          </View>
        </View>
        {later ? (
          <AppText variant="caption" color="warning">
            {totals.later} {totals.later === 1 ? 'item is' : 'items are'} priced later. Set the price from My recent
            sales once it is agreed.
          </AppText>
        ) : (
          <>
            <SegmentedToggle<Kind>
              value={kind}
              onChange={(k) => setDiscount(k, k === 'NONE' ? '' : off)}
              options={[
                { value: 'NONE', label: 'No discount' },
                { value: 'FLAT', label: '৳ off' },
                { value: 'PERCENT', label: '% off' },
              ]}
            />
            {kind !== 'NONE' ? (
              <NumberField
                label={kind === 'FLAT' ? 'Discount on the bill (৳)' : 'Discount on the bill (%)'}
                value={off}
                onChangeText={(v) => setDiscount(kind, v)}
                {...(billError ? { error: billError } : {})}
              />
            ) : null}
          </>
        )}
      </FormCard>

      <FormCard title="Payment">
        <CustomerPicker
          value={customer}
          onChange={setCustomer}
          {...(customerMissing
            ? { error: customerError }
            : {})}
        />
        <View style={styles.paid}>
          <NumberField label={later ? 'Advance taken now' : 'Paid now'} value={paidText} onChangeText={setPaidText} error={shown.paid} />
          <View style={styles.quick}>
            {later ? null : (
              <View style={styles.flex}>
                <Button variant="secondary" label="Full" onPress={() => setPaidText(String(totals.total))} block />
              </View>
            )}
            <View style={styles.flex}>
              <Button variant="secondary" label="None" onPress={() => setPaidText('0')} block />
            </View>
          </View>
          {later && paid !== null ? (
            <AppText variant="caption" color="muted">
              {paid > 0
                ? `Kept as ${customer?.name ?? 'the customer'}'s advance and used on this sale once it is priced.`
                : 'No money now: the full amount is due once it is priced.'}
            </AppText>
          ) : null}
          {due !== null ? (
            <AppText variant="data" color={due > 0 ? 'warning' : 'success'}>
              {due > 0 ? `Due after this: ${formatMoney(due)}` : 'Paid in full'}
            </AppText>
          ) : null}
        </View>
        {paid !== null && paid > 0 ? (
          <PickerField<CounterAccount>
            label="Paid into"
            value={account}
            options={accounts.data ?? []}
            getKey={(a) => a.id}
            getLabel={(a) => a.label}
            getSubLabel={(a) => a.type.replace(/_/g, ' ').toLowerCase()}
            onChange={setAccount}
            error={shown.account}
            loading={accounts.isLoading}
            {...(accounts.isError ? { onRetry: () => void accounts.refetch() } : {})}
          />
        ) : null}
        <TextField label="Note (optional)" value={note} onChangeText={setNote} />
      </FormCard>

      {failure ? (
        <View style={styles.failure}>
          <Note icon="alert-circle" tone="critical" title="Not saved" body={failure.message} />
          {failure.bottleIds.length > 0 ? (
            <Button
              variant="secondary"
              label="Remove these bottles"
              block
              onPress={() => {
                update((b) => removeBottles(b, failure.bottleIds));
                setFailure(null);
                router.replace('/sales/new' as Href);
              }}
            />
          ) : null}
        </View>
      ) : null}
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  lines: { gap: Spacing.sm },
  total: { flexDirection: 'row', alignItems: 'baseline', gap: Spacing.md },
  paid: { gap: Spacing.sm },
  quick: { flexDirection: 'row', gap: Spacing.sm },
  failure: { gap: Spacing.sm },
});
