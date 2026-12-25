import { useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui/text';
import { Button } from '@/components/ui/button';
import { NumberField } from '@/components/ui/number-field';
import { SegmentedToggle } from '@/components/ui/segmented-toggle';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { netOf, type Discount } from '@/lib/basket';
import { formatMoney } from '@/lib/format';

type Kind = 'NONE' | 'FLAT' | 'PERCENT';

type PriceSheetProps = {
  title: string;
  /** How many units the price applies to; a flat discount is off this whole item. */
  quantity: number;
  /** What one unit cost the farm, or null when unknown. Shown beside the price so it isn't set below it. */
  cost: number | null;
  /** E.g. "average of 3 bottles". */
  costNote?: string;
  initialPrice: number | null;
  initialDiscount: Discount | null;
  confirmLabel: string;
  onConfirm: (price: number, discount: Discount | null) => void;
  /** "Price later": save the sale without this price and set it on the sale afterwards. */
  onLater?: () => void;
};

/**
 * Price and discount for one item, with its purchase cost in view. Used as the scanner's pop-up for the first
 * bottle of an item, and as the editor for a row in the basket table. A price at or below cost warns but never
 * blocks -- selling at a loss is the manager's call.
 */
export function PriceSheet({
  title,
  quantity,
  cost,
  costNote,
  initialPrice,
  initialDiscount,
  confirmLabel,
  onConfirm,
  onLater,
}: PriceSheetProps) {
  const [price, setPrice] = useState(initialPrice === null ? '' : String(initialPrice));
  const [kind, setKind] = useState<Kind>(initialDiscount?.type ?? 'NONE');
  const [off, setOff] = useState(initialDiscount ? String(initialDiscount.value) : '');

  const priceNum = Number(price) || 0;
  const offNum = Number(off) || 0;
  const discount: Discount | null = kind === 'NONE' || offNum <= 0 ? null : { type: kind, value: offNum };
  const gross = priceNum * quantity;
  const offError =
    kind === 'PERCENT' && offNum > 100
      ? "A percent can't be over 100."
      : kind === 'FLAT' && offNum > gross
        ? 'The discount is more than this item comes to.'
        : undefined;
  const net = netOf(quantity, priceNum, discount);
  const perUnit = quantity > 0 ? Math.round((net / quantity) * 100) / 100 : 0;
  const belowCost = cost !== null && priceNum > 0 && perUnit <= cost;

  return (
    <View style={styles.wrap}>
      <AppText variant="h2" numberOfLines={2}>
        {title}
      </AppText>

      <View style={styles.costRow}>
        <View style={styles.flex}>
          <AppText variant="eyebrow" color="muted">
            Purchase cost
          </AppText>
          {costNote ? (
            <AppText variant="caption" color="muted">
              {costNote}
            </AppText>
          ) : null}
        </View>
        <AppText variant="h2">{cost === null ? 'Unknown' : formatMoney(cost)}</AppText>
      </View>

      <NumberField
        label="Price for each"
        value={price}
        onChangeText={setPrice}
        warn={belowCost}
        helper={belowCost ? `At or below cost (${formatMoney(cost ?? 0)}).` : undefined}
        helperColor={belowCost ? 'warning' : undefined}
        autoFocus
      />

      <SegmentedToggle<Kind>
        value={kind}
        onChange={setKind}
        options={[
          { value: 'NONE', label: 'No discount' },
          { value: 'FLAT', label: '৳ off' },
          { value: 'PERCENT', label: '% off' },
        ]}
      />
      {kind !== 'NONE' ? (
        <NumberField
          label={kind === 'FLAT' ? 'Discount on this item (৳)' : 'Discount (%)'}
          value={off}
          onChangeText={setOff}
          error={offError}
        />
      ) : null}

      {priceNum > 0 && !offError ? (
        <AppText variant="caption" color="muted">
          {quantity} × {formatMoney(priceNum)} {discount ? 'less the discount ' : ''}= {formatMoney(net)}
        </AppText>
      ) : null}

      <Button
        label={confirmLabel}
        onPress={() => onConfirm(priceNum, discount)}
        disabled={priceNum <= 0 || !!offError}
      />
      {onLater ? (
        <>
          <Button variant="secondary" label="Price later" icon="clock" onPress={onLater} />
          <AppText variant="caption" color="muted">
            Not agreed yet? Save the sale now and set the price on it later. Money taken counts as the customer&apos;s
            advance.
          </AppText>
        </>
      ) : null}
    </View>
  );
}

/** A PriceSheet (or any sheet content) sliding up over the screen, for the table's edit and the stock-item flow. */
export function SheetModal({
  visible,
  onClose,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
      {/* The 85% cap lives here, against the screen. On the ScrollView it was 85% of this wrapper, which is the
          content's own height, so the bottom 15% (Cancel) was always cut off and the page showed through. */}
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.sheetWrap}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          style={[styles.sheet, { backgroundColor: theme.surface }]}
          contentContainerStyle={{ padding: Spacing.lg, paddingBottom: insets.bottom + Spacing.lg }}
        >
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  wrap: { gap: Spacing.md },
  costRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' },
  sheetWrap: { maxHeight: '85%' },
  sheet: { flexShrink: 1, borderTopLeftRadius: Radius.card, borderTopRightRadius: Radius.card },
});
